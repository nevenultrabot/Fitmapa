-- 018 — Poruke (chat) između vežbača i trenera
-- • Svako prijavljen može da piše treneru; trener može da započne razgovor sa svojim vežbačem.
-- • Razgovor = jedan par (trener, vežbač). Poruke su tekst i/ili slika (privatno skladište "chat").
-- • „Pročitano”: svaka strana ima svoje vreme čitanja (trainer_read_at / client_read_at).
-- • Nova poruka → push obaveštenje primaocu (ista Edge Function push-notify, kind = 'message').
-- • Poruke stižu uživo (Supabase Realtime), uz ista pravila pristupa (RLS).

-- ───────────── tabele ─────────────
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainers(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_message text,          -- kratak pregled poslednje poruke (za listu razgovora)
  last_sender uuid,
  trainer_read_at timestamptz,
  client_read_at timestamptz,
  unique (trainer_id, client_id),
  check (trainer_id <> client_id)
);
create index if not exists conversations_client_idx on public.conversations (client_id, last_message_at desc);
create index if not exists conversations_trainer_idx on public.conversations (trainer_id, last_message_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text check (body is null or char_length(body) <= 4000),
  image_path text,
  created_at timestamptz not null default now(),
  check (nullif(btrim(coalesce(body, '')), '') is not null or image_path is not null)
);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at desc);

-- da li je korisnik učesnik razgovora (koriste pravila ispod i skladište)
create or replace function public.is_conversation_member(p_conv uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conv and auth.uid() in (c.trainer_id, c.client_id)
  );
$$;

-- ───────────── pravila pristupa (RLS) ─────────────
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select to authenticated using (auth.uid() in (trainer_id, client_id));
-- razgovor se pravi samo preko start_conversation(), menja samo okidačem i mark_conversation_read()

drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated using (public.is_conversation_member(conversation_id));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id)
    and (image_path is null or image_path like conversation_id::text || '/%')
  );

-- ───────────── započni (ili nađi) razgovor ─────────────
-- Vežbač (ili bilo ko prijavljen) → odobren trener.
-- Trener → vežbač koji je kod njega već zakazivao.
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

  insert into public.conversations (trainer_id, client_id)
  values (v_trainer, v_client)
  on conflict (trainer_id, client_id) do nothing;

  select c.id into v_id from public.conversations c where c.trainer_id = v_trainer and c.client_id = v_client;
  return v_id;
end;
$$;
grant execute on function public.start_conversation(uuid) to authenticated;

-- ───────────── pročitano ─────────────
create or replace function public.mark_conversation_read(p_conv uuid)
returns void language sql security definer set search_path = '' as $$
  update public.conversations c set
    trainer_read_at = case when c.trainer_id = auth.uid() then now() else c.trainer_read_at end,
    client_read_at  = case when c.client_id  = auth.uid() then now() else c.client_read_at  end
  where c.id = p_conv and auth.uid() in (c.trainer_id, c.client_id);
$$;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- broj nepročitanih poruka (za značku na „Poruke”)
create or replace function public.unread_messages()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.conversations c
  join public.messages m on m.conversation_id = c.id
  where auth.uid() in (c.trainer_id, c.client_id)
    and m.sender_id <> auth.uid()
    and m.created_at > coalesce(case when c.trainer_id = auth.uid() then c.trainer_read_at else c.client_read_at end, '-infinity');
$$;
grant execute on function public.unread_messages() to authenticated;

-- lista razgovora sa imenom i slikom druge strane + brojem nepročitanih
create or replace function public.my_conversations()
returns table (
  id uuid, other_id uuid, other_name text, other_avatar text, i_am_trainer boolean,
  last_message text, last_sender uuid, last_message_at timestamptz, other_read_at timestamptz, unread integer
) language sql stable security definer set search_path = '' as $$
  select c.id,
    case when c.trainer_id = auth.uid() then c.client_id else c.trainer_id end,
    p.full_name,
    case when c.trainer_id = auth.uid() then null else t.avatar_url end,
    c.trainer_id = auth.uid(),
    c.last_message, c.last_sender, c.last_message_at,
    case when c.trainer_id = auth.uid() then c.client_read_at else c.trainer_read_at end,
    (select count(*)::int from public.messages m
      where m.conversation_id = c.id and m.sender_id <> auth.uid()
        and m.created_at > coalesce(case when c.trainer_id = auth.uid() then c.trainer_read_at else c.client_read_at end, '-infinity'))
  from public.conversations c
  join public.profiles p on p.id = case when c.trainer_id = auth.uid() then c.client_id else c.trainer_id end
  left join public.trainers t on t.id = c.trainer_id
  where auth.uid() in (c.trainer_id, c.client_id)
  order by c.last_message_at desc;
$$;
grant execute on function public.my_conversations() to authenticated;

-- ───────────── posle nove poruke: pregled u razgovoru + push ─────────────
alter table public.push_events add column if not exists message_id uuid references public.messages(id) on delete cascade;
alter table public.push_events alter column booking_id drop not null;

create or replace function public.messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_c public.conversations;
  v_to uuid;
  v_id bigint;
begin
  update public.conversations c set
    last_message_at = new.created_at,
    last_message = case when nullif(btrim(coalesce(new.body, '')), '') is null then '📷' else left(new.body, 140) end,
    last_sender = new.sender_id,
    trainer_read_at = case when c.trainer_id = new.sender_id then new.created_at else c.trainer_read_at end,
    client_read_at  = case when c.client_id  = new.sender_id then new.created_at else c.client_read_at  end
  where c.id = new.conversation_id
  returning * into v_c;

  begin
    v_to := case when v_c.trainer_id = new.sender_id then v_c.client_id else v_c.trainer_id end;
    if exists (select 1 from public.push_subscriptions s where s.user_id = v_to) then
      insert into public.push_events (message_id, kind) values (new.id, 'message') returning id into v_id;
      perform net.http_post(
        url  := 'https://hrafyliyiwzfybutucwx.supabase.co/functions/v1/push-notify',
        body := jsonb_build_object('event_id', v_id)
      );
    end if;
  exception when others then
    null; -- obaveštenje nikad ne sme da pokvari slanje poruke
  end;
  return new;
end;
$$;

drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert after insert on public.messages
  for each row execute function public.messages_after_insert();

-- ───────────── uživo (Realtime) ─────────────
do $$ begin
  begin alter publication supabase_realtime add table public.messages; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.conversations; exception when duplicate_object then null; end;
end $$;

-- ───────────── slike u porukama: privatno skladište "chat" ─────────────
-- putanja: <id razgovora>/<ime>.jpg — vide je samo učesnici razgovora
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists chat_select_member on storage.objects;
create policy chat_select_member on storage.objects for select to authenticated
  using (bucket_id = 'chat' and public.is_conversation_member(((storage.foldername(name))[1])::uuid));

drop policy if exists chat_insert_member on storage.objects;
create policy chat_insert_member on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and public.is_conversation_member(((storage.foldername(name))[1])::uuid));
