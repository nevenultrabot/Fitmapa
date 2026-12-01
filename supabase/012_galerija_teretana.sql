-- =====================================================================
--  FitMapa — izmena 012: GALERIJA TERETANE
--  Pokreni JEDNOM u Supabase → SQL Editor → New query (posle 011).
--
--  Svaka teretana ima svoju galeriju — najviše 10 slika.
--  Slike dodaje i briše samo administrator (Teretana → Uredi teretanu → Galerija).
-- =====================================================================

alter table public.gyms add column if not exists photos text[] not null default '{}';

-- najviše 10 slika po teretani
alter table public.gyms drop constraint if exists gyms_photos_max_10;
alter table public.gyms add constraint gyms_photos_max_10 check (cardinality(photos) <= 10);

-- izmene teretana su dozvoljene po kolonama; menjati ih može samo admin (pravilo gyms_update)
grant update (photos) on public.gyms to authenticated;
