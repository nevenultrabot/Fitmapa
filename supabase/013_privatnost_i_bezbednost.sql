-- 013: Privatnost i bezbednost pre puštanja u javnost
--
-- Šta radi:
--   1. Profili: neprijavljeni vide samo objavljene i odobrene trenere, i to bez telefona
--      i bez oznake admina. Neodobreni treneri više nisu javni.
--   2. Vežbači trenera: imena vidi samo taj trener (i admin). Ostali vide samo broj.
--   3. Veze trener–vežbač (trainer_clients) vidi samo trener, vežbač i admin.
--   4. Okidačke funkcije (triggeri) više ne mogu da se pozovu spolja preko API-ja.
--   5. Brže provere u pravilima pristupa: auth.uid() -> (select auth.uid()).
--   6. Indeksi na stranim ključevima koji ih nisu imali.
--   7. Uklonjena nepotrebna prava (TRUNCATE, TRIGGER, REFERENCES) za anon/authenticated.
--
-- Bezbedno je pokrenuti više puta. Sve ide u jednoj transakciji: ili sve prođe, ili ništa.

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. PROFILI
-- ─────────────────────────────────────────────────────────────

-- Neprijavljeni (anon) ne smeju da čitaju telefon i is_admin
revoke select on public.profiles from anon;
grant select (id, role, full_name, created_at) on public.profiles to anon;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select
  using (
    -- svoj profil
    id = (select auth.uid())
    -- admin vidi sve
    or (select public.is_admin())
    -- javno: samo objavljeni i odobreni treneri
    or (
      role = 'trainer'
      and exists (
        select 1 from public.trainers t
         where t.id = profiles.id and t.is_published and t.is_approved
      )
    )
    -- trener vidi vežbače koji su kod njega zakazivali
    or exists (
      select 1 from public.bookings b
       where b.trainer_id = (select auth.uid()) and b.client_id = profiles.id
    )
    -- vežbač vidi trenere kod kojih je zakazivao (i kad trener više nije javan)
    or exists (
      select 1 from public.bookings b
       where b.client_id = (select auth.uid()) and b.trainer_id = profiles.id
    )
    -- veza trener–vežbač (zahtev ili prihvaćen) u oba smera
    or exists (
      select 1 from public.trainer_clients tc
       where (tc.trainer_id = (select auth.uid()) and tc.client_id = profiles.id)
          or (tc.client_id = (select auth.uid()) and tc.trainer_id = profiles.id)
    )
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────────
-- 2. SPISAK VEŽBAČA TRENERA
--    Trener i admin vide imena. Svi ostali dobijaju isti broj redova,
--    ali bez imena, bez pravog ID-ja i bez datuma.
-- ─────────────────────────────────────────────────────────────

create or replace function public.trainer_client_list(p_trainer_id uuid)
returns table(client_id uuid, full_name text, since timestamp with time zone)
language sql
stable
security definer
set search_path to ''
as $function$
  with me as (
    select (p_trainer_id = auth.uid() or public.is_admin()) as can_see
  )
  select
    case when me.can_see then tc.client_id
         else md5(tc.trainer_id::text || ':' || tc.client_id::text)::uuid end,
    case when me.can_see then coalesce(nullif(p.full_name, ''), 'Vežbač')
         else 'Vežbač' end,
    case when me.can_see then tc.accepted_at else null end
    from public.trainer_clients tc
    join public.profiles p on p.id = tc.client_id
    join public.trainers t on t.id = tc.trainer_id
    cross join me
   where tc.trainer_id = p_trainer_id
     and tc.status = 'accepted'
     and ((t.is_published and t.is_approved) or me.can_see)
   order by tc.accepted_at desc nulls last;
$function$;

-- ─────────────────────────────────────────────────────────────
-- 3. VEZE TRENER–VEŽBAČ
-- ─────────────────────────────────────────────────────────────

drop policy if exists trainer_clients_select on public.trainer_clients;
create policy trainer_clients_select on public.trainer_clients
  for select
  using (
    trainer_id = (select auth.uid())
    or client_id = (select auth.uid())
    or (select public.is_admin())
  );

-- ─────────────────────────────────────────────────────────────
-- 4. OKIDAČKE FUNKCIJE — ne smeju da se pozivaju preko API-ja
--    (okidači i dalje rade normalno; Postgres ne proverava ovo pravo kad okidač radi)
-- ─────────────────────────────────────────────────────────────

revoke execute on function public.bookings_push()     from public, anon, authenticated;
revoke execute on function public.gyms_set_approval() from public, anon, authenticated;
revoke execute on function public.handle_new_user()   from public, anon, authenticated;

-- is_trainer koriste samo prijavljeni (pravilo za trainer_gyms)
revoke execute on function public.is_trainer() from public, anon;
grant  execute on function public.is_trainer() to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5. BRŽE PROVERE U PRAVILIMA PRISTUPA
-- ─────────────────────────────────────────────────────────────

drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings
  for select
  using (client_id = (select auth.uid()) or trainer_id = (select auth.uid()));

drop policy if exists gyms_select on public.gyms;
create policy gyms_select on public.gyms
  for select
  using (is_approved or created_by = (select auth.uid()) or (select public.is_admin()));

drop policy if exists gyms_insert on public.gyms;
create policy gyms_insert on public.gyms
  for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));

drop policy if exists gyms_update on public.gyms;
create policy gyms_update on public.gyms
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists push_select_own on public.push_subscriptions;
create policy push_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_delete_own on public.push_subscriptions;
create policy push_delete_own on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists slots_delete_own on public.slots;
create policy slots_delete_own on public.slots
  for delete to authenticated
  using (trainer_id = (select auth.uid()) and status <> 'booked');

drop policy if exists trainer_gyms_insert on public.trainer_gyms;
create policy trainer_gyms_insert on public.trainer_gyms
  for insert to authenticated
  with check (trainer_id = (select auth.uid()) and (select public.is_trainer()));

drop policy if exists trainer_gyms_delete on public.trainer_gyms;
create policy trainer_gyms_delete on public.trainer_gyms
  for delete to authenticated
  using (trainer_id = (select auth.uid()));

drop policy if exists trainers_select on public.trainers;
create policy trainers_select on public.trainers
  for select
  using ((is_published and is_approved) or id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists trainers_update_own on public.trainers;
create policy trainers_update_own on public.trainers
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ─────────────────────────────────────────────────────────────
-- 6. INDEKSI NA STRANIM KLJUČEVIMA
-- ─────────────────────────────────────────────────────────────

create index if not exists bookings_gym_idx           on public.bookings (gym_id);
create index if not exists gyms_created_by_idx        on public.gyms (created_by);
create index if not exists push_events_booking_idx    on public.push_events (booking_id);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create index if not exists trainer_gyms_gym_idx       on public.trainer_gyms (gym_id);

-- ─────────────────────────────────────────────────────────────
-- 7. NEPOTREBNA PRAVA
--    (TRUNCATE zaobilazi pravila pristupa; aplikacija ga nikad ne koristi)
-- ─────────────────────────────────────────────────────────────

revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

commit;
