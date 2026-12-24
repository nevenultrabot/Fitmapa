-- 019 — End-to-end šifrovane Poruke
-- • Poruke se šifruju i otključavaju SAMO na uređajima učesnika (lib/e2e.js). Baza čuva nečitljiv zapis.
-- • chat_keys: javni ključ svakog naloga + rezervna kopija privatnog ključa, zaključana kodom za
--   oporavak (28 znakova) koji baza nikad ne vidi.
-- • Baza i dalje zna: ko, kome, kada i tip poruke (tekst / link / slika).
-- • Administrator može da resetuje ključ (izgubljen kod), ali time NE može da otključa stare poruke.
-- PAŽNJA: briše sve dosadašnje (čitljive) poruke i kolone u kojima je stajao tekst.

-- ───────────── ključevi ─────────────
create table if not exists public.chat_keys (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  public_key text not null check (char_length(public_key) between 80 and 200),
  backup text not null check (char_length(backup) between 100 and 2000),
  created_at timestamptz not null default now(),
  retired_at timestamptz,            -- resetovan; stare poruke i dalje pokazuju na njega
  reset_requested_at timestamptz     -- korisnik je izgubio kod i traži reset
);
create unique index if not exists chat_keys_active on public.chat_keys (user_id) where retired_at is null;
create index if not exists chat_keys_user on public.chat_keys (user_id);
alter table public.chat_keys enable row level security;   -- bez pravila: pristup samo preko funkcija ispod
revoke all on public.chat_keys from anon, authenticated;

-- ───────────── poruke: samo šifrovan zapis ─────────────
delete from public.messages;
alter table public.messages drop column if exists body;   -- zajedno sa proverama koje su je koristile
alter table public.messages
  add column if not exists kind text not null default 'text',
  add column if not exists ciphertext text not null,
  add column if not exists iv text not null,
  add column if not exists sender_key uuid not null references public.chat_keys(id),
  add column if not exists recipient_key uuid references public.chat_keys(id);  -- null: primalac još nema ključ
alter table public.messages drop constraint if exists messages_e2e_check;
alter table public.messages add constraint messages_e2e_check check (
  kind in ('text', 'link', 'image')
  and (kind = 'image') = (image_path is not null)
  and char_length(ciphertext) between 20 and 60000
  and char_length(iv) = 16
);
create index if not exists messages_waiting_idx on public.messages (sender_id) where recipient_key is null;

alter table public.conversations drop column if exists last_message;
alter table public.conversations add column if not exists keys_changed_at timestamptz;

-- pre upisa: vreme određuje server, a ključevi moraju biti važeći u tom trenutku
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

  if not exists (select 1 from public.chat_keys k where k.id = new.sender_key and k.user_id = new.sender_id and k.retired_at is null) then
    raise exception 'stale_key';
  end if;
  select k.id into v_key from public.chat_keys k where k.user_id = v_other and k.retired_at is null;
  if new.recipient_key is distinct from v_key then raise exception 'stale_key'; end if;

  new.created_at := clock_timestamp();
  return new;
end;
$$;
drop trigger if exists messages_before_insert on public.messages;
create trigger messages_before_insert before insert on public.messages
  for each row execute function public.messages_before_insert();

-- posle upisa: razgovor + push (server ne zna tekst, pa ga nigde i ne upisuje)
create or replace function public.messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_c public.conversations;
  v_to uuid;
  v_id bigint;
begin
  update public.conversations c set
    last_message_at = new.created_at,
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

-- ───────────── funkcije za ključeve ─────────────
-- moji ključevi (aktivni i raniji) sa zaključanom rezervnom kopijom
create or replace function public.my_chat_keys()
returns table (id uuid, public_key text, backup text, active boolean, reset_requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.id, k.public_key, k.backup, k.retired_at is null, k.reset_requested_at
  from public.chat_keys k where k.user_id = auth.uid() order by k.created_at desc;
$$;

-- javni ključevi: moji i svih sa kojima imam razgovor
create or replace function public.chat_public_keys()
returns table (id uuid, user_id uuid, public_key text, active boolean)
language sql stable security definer set search_path = '' as $$
  select k.id, k.user_id, k.public_key, k.retired_at is null
  from public.chat_keys k
  where k.user_id = auth.uid()
     or exists (select 1 from public.conversations c
                where (c.trainer_id = auth.uid() and c.client_id = k.user_id)
                   or (c.client_id = auth.uid() and c.trainer_id = k.user_id));
$$;

-- upiši svoj prvi ključ (ili nov, posle reseta)
create or replace function public.register_chat_key(p_id uuid, p_public_key text, p_backup text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  begin
    insert into public.chat_keys (id, user_id, public_key, backup) values (p_id, auth.uid(), p_public_key, p_backup);
  exception when unique_violation then
    raise exception 'key_exists';
  end;
  -- javi drugoj strani (uživo), da njen uređaj otključa poruke koje su čekale
  update public.conversations set keys_changed_at = now() where auth.uid() in (trainer_id, client_id);
end;
$$;

create or replace function public.request_chat_key_reset()
returns void language sql security definer set search_path = '' as $$
  update public.chat_keys set reset_requested_at = now() where user_id = auth.uid() and retired_at is null;
$$;

-- moje poruke poslate dok primalac nije imao ključ, a sada ga ima
create or replace function public.my_waiting_messages()
returns table (id uuid, conversation_id uuid, kind text, ciphertext text, iv text, sender_id uuid, sender_key uuid, recipient_key uuid, new_key uuid)
language sql stable security definer set search_path = '' as $$
  select m.id, m.conversation_id, m.kind, m.ciphertext, m.iv, m.sender_id, m.sender_key, m.recipient_key, k.id
  from public.messages m
  join public.conversations c on c.id = m.conversation_id
  join public.chat_keys sk on sk.id = m.sender_key and sk.retired_at is null
  join public.chat_keys k on k.retired_at is null
    and k.user_id = case when c.trainer_id = m.sender_id then c.client_id else c.trainer_id end
  where m.sender_id = auth.uid() and m.recipient_key is null
  order by m.created_at limit 200;
$$;

-- pošiljalac ponovo šifruje takvu poruku za primaoca (jednom)
create or replace function public.seal_message(p_id uuid, p_ciphertext text, p_iv text, p_recipient_key uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.messages m set ciphertext = p_ciphertext, iv = p_iv, recipient_key = p_recipient_key
  from public.conversations c, public.chat_keys k
  where m.id = p_id and m.sender_id = auth.uid() and m.recipient_key is null
    and c.id = m.conversation_id
    and k.id = p_recipient_key and k.retired_at is null
    and k.user_id = case when c.trainer_id = m.sender_id then c.client_id else c.trainer_id end;
end;
$$;

-- lista razgovora: poslednja poruka ide šifrovana, otključava je uređaj
drop function if exists public.my_conversations();
create function public.my_conversations()
returns table (
  id uuid, other_id uuid, other_name text, other_avatar text, i_am_trainer boolean, other_has_key boolean,
  last_sender uuid, last_message_at timestamptz, other_read_at timestamptz, unread integer, last_message jsonb
) language sql stable security definer set search_path = '' as $$
  select c.id, o.other_id, p.full_name,
    case when c.trainer_id = auth.uid() then null else t.avatar_url end,
    c.trainer_id = auth.uid(),
    exists (select 1 from public.chat_keys k where k.user_id = o.other_id and k.retired_at is null),
    c.last_sender, c.last_message_at,
    case when c.trainer_id = auth.uid() then c.client_read_at else c.trainer_read_at end,
    (select count(*)::int from public.messages m
      where m.conversation_id = c.id and m.sender_id <> auth.uid()
        and m.created_at > coalesce(case when c.trainer_id = auth.uid() then c.trainer_read_at else c.client_read_at end, '-infinity')),
    (select to_jsonb(m) from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1)
  from public.conversations c
  cross join lateral (select case when c.trainer_id = auth.uid() then c.client_id else c.trainer_id end as other_id) o
  join public.profiles p on p.id = o.other_id
  left join public.trainers t on t.id = c.trainer_id
  where auth.uid() in (c.trainer_id, c.client_id)
  order by c.last_message_at desc;
$$;

-- ───────────── administrator ─────────────
create or replace function public.admin_chat_keys()
returns table (user_id uuid, full_name text, role text, email text, key_created_at timestamptz, reset_requested_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return query
    select k.user_id, p.full_name, p.role, u.email::text, k.created_at, k.reset_requested_at
    from public.chat_keys k
    join public.profiles p on p.id = k.user_id
    join auth.users u on u.id = k.user_id
    where k.retired_at is null
    order by k.reset_requested_at desc nulls last, p.full_name;
end;
$$;

-- reset: korisnik pri sledećem ulasku u Poruke pravi nov ključ; stare poruke ostaju zaključane
create or replace function public.admin_reset_chat_key(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  update public.chat_keys set retired_at = now(), reset_requested_at = null where user_id = p_user and retired_at is null;
  update public.conversations set keys_changed_at = now() where p_user in (trainer_id, client_id);
end;
$$;

-- broj na „Administracija”: i zahtevi za reset ključa
create or replace function public.admin_pending_count()
returns integer language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then
    (select count(*) from public.trainers where is_published and not is_approved)::int
    + (select count(*) from public.gyms where not is_approved)::int
    + (select count(*) from public.chat_keys where retired_at is null and reset_requested_at is not null)::int
  else 0 end;
$$;

-- samo prijavljeni
do $$
declare f text;
begin
  foreach f in array array[
    'my_chat_keys()', 'chat_public_keys()', 'register_chat_key(uuid, text, text)', 'request_chat_key_reset()',
    'my_waiting_messages()', 'seal_message(uuid, text, text, uuid)', 'my_conversations()',
    'admin_chat_keys()', 'admin_reset_chat_key(uuid)'
  ] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
revoke all on function public.messages_before_insert() from public, anon, authenticated;

-- ───────────── slike: u skladištu je samo šifrovan fajl ─────────────
update storage.buckets set allowed_mime_types = array['application/octet-stream'] where id = 'chat';
