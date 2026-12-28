-- 020 — Zaštita od spama u Porukama + zatvaranje funkcija za neprijavljene
-- • najviše 30 poruka u minuti i 500 u 24 sata po nalogu
-- • vežbač može da započne najviše 15 novih razgovora u 24 sata (postojeći se ne broje)

create index if not exists messages_sender_idx on public.messages (sender_id, created_at desc);

create or replace function public.messages_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_other uuid;
  v_key uuid;
begin
  select case when c.trainer_id = new.sender_id then c.client_id else c.trainer_id end into v_other
  from public.conversations c
  where c.id = new.conversation_id and new.sender_id in (c.trainer_id, c.client_id);
  if v_other is null then raise exception 'not_allowed'; end if;

  -- jedan po jedan upis po nalogu, da se ograničenje ne zaobiđe istovremenim slanjem
  perform pg_advisory_xact_lock(hashtextextended('poruke:' || new.sender_id::text, 0));
  if (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > clock_timestamp() - interval '1 minute') >= 30
     or (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > clock_timestamp() - interval '24 hours') >= 500 then
    raise exception 'too_many_messages';
  end if;

  if not exists (select 1 from public.chat_keys k where k.id = new.sender_key and k.user_id = new.sender_id and k.retired_at is null) then
    raise exception 'stale_key';
  end if;
  select k.id into v_key from public.chat_keys k where k.user_id = v_other and k.retired_at is null;
  if new.recipient_key is distinct from v_key then raise exception 'stale_key'; end if;

  new.created_at := clock_timestamp();
  return new;
end;
$$;

create or replace function public.start_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_trainer uuid;
  v_client uuid;
  v_id uuid;
begin
  if v_me is null then raise exception 'not_signed_in'; end if;
  if p_other is null or p_other = v_me then raise exception 'bad_user'; end if;

  if exists (select 1 from public.trainers t where t.id = p_other and t.is_approved) then
    v_trainer := p_other; v_client := v_me;            -- pišem treneru
  elsif exists (select 1 from public.trainers t where t.id = v_me)
        and (exists (select 1 from public.bookings b where b.trainer_id = v_me and b.client_id = p_other)
             or exists (select 1 from public.trainer_clients tc where tc.trainer_id = v_me and tc.client_id = p_other)) then
    v_trainer := v_me; v_client := p_other;            -- trener piše svom vežbaču
  else
    raise exception 'not_allowed';
  end if;

  select c.id into v_id from public.conversations c where c.trainer_id = v_trainer and c.client_id = v_client;
  if v_id is not null then return v_id; end if;

  if v_client = v_me then
    perform pg_advisory_xact_lock(hashtextextended('razgovori:' || v_me::text, 0));
    if (select count(*) from public.conversations c where c.client_id = v_me and c.created_at > now() - interval '24 hours') >= 15 then
      raise exception 'too_many_conversations';
    end if;
  end if;

  insert into public.conversations (trainer_id, client_id)
  values (v_trainer, v_client)
  on conflict (trainer_id, client_id) do nothing;

  select c.id into v_id from public.conversations c where c.trainer_id = v_trainer and c.client_id = v_client;
  return v_id;
end;
$$;

-- funkcije za poruke ne trebaju neprijavljenima
do $$
declare f text;
begin
  foreach f in array array['start_conversation(uuid)', 'mark_conversation_read(uuid)', 'unread_messages()', 'is_conversation_member(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
revoke all on function public.messages_after_insert() from public, anon, authenticated;
