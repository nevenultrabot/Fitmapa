-- 014: Oznaka plaćanja za odrađene treninge (podsetnik samo za trenera)
--
-- Trener u panelu (Vežbači) može svaki odrađen trening da označi:
--   'paid'   = plaćeno (zeleno)
--   'unpaid' = duguje (crveno)
-- Oznaku vidi i menja SAMO trener tog treninga. Vežbač je ne vidi.
-- Bezbedno je pokrenuti više puta.

begin;

create table if not exists public.booking_payments (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  trainer_id uuid not null references public.trainers (id) on delete cascade,
  status     text not null check (status in ('paid', 'unpaid')),
  updated_at timestamptz not null default now()
);

create index if not exists booking_payments_trainer_idx on public.booking_payments (trainer_id);

alter table public.booking_payments enable row level security;

drop policy if exists booking_payments_select_own on public.booking_payments;
create policy booking_payments_select_own on public.booking_payments
  for select to authenticated
  using (trainer_id = (select auth.uid()));

-- Upis ide samo preko funkcije ispod
revoke all on public.booking_payments from anon, authenticated;
grant select on public.booking_payments to authenticated;

-- Postavi ili ukloni oznaku (p_status = null briše oznaku)
create or replace function public.set_booking_payment(p_booking_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_trainer uuid;
begin
  select b.trainer_id into v_trainer
    from public.bookings b
   where b.id = p_booking_id;

  if v_trainer is null or v_trainer <> auth.uid() then
    raise exception 'Ovaj trening nije tvoj.';
  end if;

  if p_status is null then
    delete from public.booking_payments where booking_id = p_booking_id;
  elsif p_status in ('paid', 'unpaid') then
    insert into public.booking_payments (booking_id, trainer_id, status, updated_at)
    values (p_booking_id, v_trainer, p_status, now())
    on conflict (booking_id) do update
      set status = excluded.status, updated_at = now();
  else
    raise exception 'Nepoznata oznaka.';
  end if;
end;
$function$;

revoke execute on function public.set_booking_payment(uuid, text) from public, anon;
grant  execute on function public.set_booking_payment(uuid, text) to authenticated;

commit;
