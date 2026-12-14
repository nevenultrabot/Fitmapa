-- 015: Jezik korisnika (srpski / engleski)
--
-- Svaki nalog pamti izabrani jezik, da mu push obaveštenja stižu na tom jeziku.
--   profiles.language  = 'sr' (podrazumevano) ili 'en'
--   set_my_language()  = prijavljeni korisnik menja SAMO svoj jezik
-- Bezbedno je pokrenuti više puta.

begin;

alter table public.profiles
  add column if not exists language text not null default 'sr';

alter table public.profiles drop constraint if exists profiles_language_check;
alter table public.profiles
  add constraint profiles_language_check check (language in ('sr', 'en'));

-- jezik ne otkriva ništa lično, ali neprijavljeni ga ne trebaju (013 im daje samo id, role, full_name, created_at)

create or replace function public.set_my_language(p_lang text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Moraš biti prijavljen.';
  end if;
  if p_lang not in ('sr', 'en') then
    raise exception 'Nepoznat jezik.';
  end if;
  update public.profiles set language = p_lang where id = (select auth.uid());
end;
$$;

revoke all on function public.set_my_language(text) from public, anon;
grant execute on function public.set_my_language(text) to authenticated;

commit;
