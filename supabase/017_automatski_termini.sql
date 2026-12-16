-- 017: AUTOMATSKI TERMINI
-- Podrazumevano aplikacija sama pravi sve termine za trenera: svaki dan od 07 do 22h (poslednji 21–22h),
-- po 60 minuta, za tekuću nedelju + 4 sledeće (mesec dana unapred), u primarnoj teretani
-- (ako nema primarne — u prvoj). Trener samo blokira termine/dane kad ne radi.
-- Trener može da pređe na ručni režim (slot_mode = 'manual') i da termine pravi sam kao do sada.
-- Dopunjavanje ide svakog sata (cron fitmapa-auto-fill → auto_fill_week): pravi samo termine kojih nema,
-- postojeće (zauzete, blokirane, ručne) ne dira, pa blokiran termin ostaje blokiran.

alter table public.trainers
  add column if not exists slot_mode text not null default 'auto';
do $$ begin
  alter table public.trainers add constraint trainers_slot_mode_check check (slot_mode in ('auto', 'manual'));
exception when duplicate_object then null; end $$;

-- popuni automatske termine za jednog trenera (vraća broj novih termina)
create or replace function public.fill_auto_slots(p_trainer uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid;
  v_monday date := (select first_day from public.active_week());
  v_day date;
  v_starts timestamptz;
  v_rows int;
  v_count int := 0;
begin
  select coalesce(
           (select tg.gym_id from public.trainer_gyms tg where tg.trainer_id = p_trainer and tg.is_primary limit 1),
           (select tg.gym_id from public.trainer_gyms tg where tg.trainer_id = p_trainer order by tg.gym_id limit 1)
         )
    into v_gym;
  if v_gym is null then
    return 0;
  end if;

  for i in 0..34 loop -- tekuća nedelja + 4 sledeće
    v_day := v_monday + i;
    for h in 7..21 loop
      v_starts := (v_day::timestamp + make_interval(hours => h)) at time zone 'Europe/Belgrade';
      continue when v_starts <= now();
      -- preklapanje sa postojećim terminom (slots_no_overlap) → preskoči
      insert into public.slots (trainer_id, gym_id, starts_at, ends_at)
      values (p_trainer, v_gym, v_starts, v_starts + interval '60 minutes')
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_count := v_count + v_rows;
    end loop;
  end loop;

  return v_count;
end;
$$;

-- cron (svakog sata): dopuni termine svim trenerima u automatskom režimu
create or replace function public.auto_fill_week(p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_total int := 0;
begin
  for r in
    select t.id from public.trainers t
     where t.slot_mode = 'auto'
       and exists (select 1 from public.trainer_gyms tg where tg.trainer_id = t.id)
  loop
    v_total := v_total + public.fill_auto_slots(r.id);
  end loop;
  return v_total;
end;
$$;

-- trener bira režim; prelazak na automatski odmah popuni termine
create or replace function public.set_slot_mode(p_mode text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_trainer() then
    raise exception 'Samo treneri mogu da menjaju način pravljenja termina.';
  end if;
  if p_mode not in ('auto', 'manual') then
    raise exception 'Nepoznat način pravljenja termina.';
  end if;
  update public.trainers set slot_mode = p_mode where id = v_uid;
  if p_mode = 'auto' then
    return public.fill_auto_slots(v_uid);
  end if;
  return 0;
end;
$$;

revoke all on function public.fill_auto_slots(uuid) from public, anon, authenticated;
revoke all on function public.auto_fill_week(boolean) from public, anon, authenticated;
revoke all on function public.set_slot_mode(text) from public, anon;
grant execute on function public.set_slot_mode(text) to authenticated;

-- odmah popuni svima koji su u automatskom režimu (podrazumevano svi)
select public.auto_fill_week(true);
