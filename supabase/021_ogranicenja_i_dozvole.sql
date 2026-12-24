-- FitMapa 021 — sitna bezbednosna ograničenja (24.12.2026). NIJE POKRENUTO: pregledaj pa pokreni.
-- Ne briše i ne menja nijedan postojeći podatak. Može da se pokrene više puta.
--
-- 1) Uređaj za push obaveštenja: samo pravi push servisi (Google, Apple, Mozilla, Microsoft).
--    Bez ovoga prijavljen korisnik može da upiše proizvoljnu adresu, pa bi je naš server pozivao umesto njega.
-- 2) Najveća dužina teksta: neko bi mimo sajta mogao da upiše ime ili opis od više megabajta.
-- 3) Funkcije za poruke više ne može da poziva neko ko nije prijavljen (i sada odbijaju, ali nema potrebe da su dostupne).
-- Napomena: is_admin() namerno ostaje dostupna, koriste je pravila za čitanje i kod gostiju.

begin;

-- 1) push adrese
alter table public.push_subscriptions drop constraint if exists push_endpoint_host;
alter table public.push_subscriptions add constraint push_endpoint_host check (
  length(endpoint) <= 1000
  and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
) not valid;

-- 2) dužine (not valid = važi za nove upise; postojeći redovi se ne diraju)
alter table public.profiles drop constraint if exists profiles_len;
alter table public.profiles add constraint profiles_len check (
  length(full_name) <= 120 and length(coalesce(phone, '')) <= 40
) not valid;

alter table public.trainers drop constraint if exists trainers_len;
alter table public.trainers add constraint trainers_len check (
  length(coalesce(bio, '')) <= 2000
  and length(coalesce(price_note, '')) <= 1000
  and length(coalesce(certificates, '')) <= 2000
  and length(coalesce(instagram, '')) <= 200
  and length(coalesce(whatsapp, '')) <= 40
  and length(coalesce(viber, '')) <= 40
  and length(coalesce(contact_phone, '')) <= 40
  and length(coalesce(contact_email, '')) <= 200
  and length(coalesce(avatar_url, '')) <= 600
  and cardinality(photos) <= 30
) not valid;

-- 3) dozvole
revoke execute on function public.is_conversation_member(uuid) from public, anon;
revoke execute on function public.start_conversation(uuid) from public, anon;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
revoke execute on function public.unread_messages() from public, anon;
revoke execute on function public.messages_after_insert() from public, anon, authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.start_conversation(uuid) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.unread_messages() to authenticated;

commit;

-- VRAĆANJE NA STARO (ako zatreba):
-- alter table public.push_subscriptions drop constraint if exists push_endpoint_host;
-- alter table public.profiles drop constraint if exists profiles_len;
-- alter table public.trainers drop constraint if exists trainers_len;
-- grant execute on function public.is_conversation_member(uuid), public.start_conversation(uuid), public.mark_conversation_read(uuid), public.unread_messages() to anon;
