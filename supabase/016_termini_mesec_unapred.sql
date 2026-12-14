-- 016: Termini do mesec dana unapred (tekuća nedelja + još 4)
--
-- Trener može da napravi termine i za sledeće nedelje (npr. za paket od 10 treninga),
-- a vežbači mogu da ih zakažu. Princip ostaje isti:
--   - auto_fill_week (nedelja 22h) i dalje pravi automatski raspored SAMO ako trener
--     za tu nedelju nema nijedan termin — ako je sam napravio termine unapred, ne dira ih;
--   - weekly_cleanup briše prošle slobodne termine i sve preko granice od mesec dana.
-- Menja: create_slots (novi parametar p_week_offset 0–4), book_slot, weekly_cleanup.
-- Bezbedno je pokrenuti više puta.

begin;

-- 1) create_slots: izbor nedelje (0 = tekuća, 1 = sledeća … 4)
drop function if exists public.create_slots(uuid, integer[], time, time, integer);

create or replace function public.create_slots(
  p_gym_id uuid,
  p_weekdays integer[],
  p_start time,
  p_end time,
  p_minutes integer default 60,
  p_week_offset integer default 0
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_monday date;
  v_day date;
  v_min int;
  v_start_min int := extract(hour from p_start) * 60 + extract(minute from p_start);
  v_end_min   int := extract(hour from p_end) * 60 + extract(minute from p_end);
  v_starts timestamptz;
  v_rows int;
  v_count int := 0;
begin
  if v_uid is null or not public.is_trainer() then
    raise exception 'Samo treneri mogu da prave termine.';
  end if;
  if not exists (select 1 from public.trainer_gyms where trainer_id = v_uid and gym_id = p_gym_id) then
    raise exception 'Prvo u profilu dodaj ovu teretanu kao mesto gde radiš.';
  end if;
  if p_weekdays is null or cardinality(p_weekdays) = 0 then
    raise exception 'Izaberi bar jedan dan.';
  end if;
  if p_minutes is null or p_minutes < 15 or p_minutes > 240 then
    raise exception 'Trajanje termina mora biti između 15 i 240 minuta.';
  end if;
  if v_end_min <= v_start_min then
    raise exception 'Kraj radnog vremena mora biti posle početka.';
  end if;
  if p_week_offset is null or p_week_offset < 0 or p_week_offset > 4 then
    raise exception 'Termine možeš da praviš najviše mesec dana unapred.';
  end if;

  v_monday := (select first_day from public.active_week()) + 7 * p_week_offset;

  for i in 0..6 loop
    v_day := v_monday + i;
    if (i + 1) = any (p_weekdays) then
      v_min := v_start_min;
      while v_min + p_minutes <= v_end_min loop
        v_starts := (v_day::timestamp + make_interval(mins => v_min)) at time zone 'Europe/Belgrade';
        if v_starts > now() then
          insert into public.slots (trainer_id, gym_id, starts_at, ends_at)
          values (v_uid, p_gym_id, v_starts, v_starts + make_interval(mins => p_minutes))
          on conflict do nothing;          -- preskoči termine koji se preklapaju sa postojećim
          get diagnostics v_rows = row_count;
          v_count := v_count + v_rows;
        end if;
        v_min := v_min + p_minutes;
      end loop;
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.create_slots(uuid, integer[], time, time, integer, integer) from public, anon;
grant execute on function public.create_slots(uuid, integer[], time, time, integer, integer) to authenticated;

-- 2) book_slot: zakazivanje do kraja 4. sledeće nedelje; do 20 budućih treninga (paketi)
create or replace function public.book_slot(p_slot_id uuid, p_note text default null, p_gym_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_slot public.slots;
  v_gym uuid;
  v_status text := 'confirmed';
  v_expires timestamptz;
  v_booking_id uuid;
begin
  if v_uid is null then
    raise exception 'Morate biti prijavljeni da biste zakazali termin.';
  end if;

  if (select count(*) from public.bookings b join public.slots s on s.id = b.slot_id
      where b.client_id = v_uid and b.status in ('confirmed', 'pending') and s.starts_at > now()) >= 20 then
    raise exception 'Imate previše zakazanih termina. Otkažite neki pre nego što zakažete novi.';
  end if;

  select * into v_slot from public.slots where id = p_slot_id;
  if not found then
    raise exception 'Ovaj termin više nije slobodan.';
  end if;
  if not exists (select 1 from public.trainers where id = v_slot.trainer_id and is_published and is_approved) then
    raise exception 'Ovaj trener trenutno ne prima rezervacije.';
  end if;

  v_gym := coalesce(p_gym_id, v_slot.gym_id);
  if v_gym <> v_slot.gym_id then
    if not exists (select 1 from public.trainer_gyms where trainer_id = v_slot.trainer_id and gym_id = v_gym) then
      raise exception 'Trener ne radi u toj teretani.';
    end if;
    v_status := 'pending';
    v_expires := least(now() + interval '12 hours', v_slot.starts_at - interval '2 hours');
    if v_expires <= now() + interval '15 minutes' then
      raise exception 'Trening u drugoj teretani može da se zatraži najkasnije 2 sata pre početka.';
    end if;
  end if;

  update public.slots
     set status = 'booked'
   where id = p_slot_id
     and status = 'open'
     and starts_at > now()
     and starts_at < (select week_end from public.active_week()) + interval '28 days'
     and trainer_id <> v_uid
  returning * into v_slot;

  if not found then
    raise exception 'Ovaj termin više nije slobodan.';
  end if;

  insert into public.bookings (slot_id, trainer_id, client_id, note, gym_id, status, expires_at)
  values (v_slot.id, v_slot.trainer_id, v_uid, nullif(trim(p_note), ''), v_gym, v_status, v_expires)
  returning id into v_booking_id;

  return jsonb_build_object('id', v_booking_id, 'status', v_status, 'expires_at', v_expires);
end;
$$;

-- 3) weekly_cleanup: briše prošle slobodne termine i one preko granice od mesec dana
--    (ranije je brisao i SVE buduće nedelje — zato termini unapred nisu mogli da opstanu)
create or replace function public.weekly_cleanup()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_rows int;
begin
  select week_start, week_end + interval '28 days' into v_start, v_end from public.active_week();

  delete from public.slots s
   where s.status <> 'booked'
     and (s.starts_at < v_start or s.starts_at >= v_end);

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

commit;
