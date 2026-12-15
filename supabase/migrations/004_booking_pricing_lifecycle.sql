alter table public.bookings
  add column if not exists promo_code text,
  add column if not exists promo_discount_kobo bigint not null default 0,
  add column if not exists chauffeur_fee_kobo bigint not null default 0,
  add column if not exists completed_at timestamptz;

update public.bookings
set completed_at = coalesce(
  deposit_release_at - interval '24 hours',
  (end_date::timestamp at time zone 'UTC'),
  now()
)
where status = 'completed' and completed_at is null;

create or replace function public.drivehub_set_booking_completed_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at = coalesce(new.completed_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists drivehub_set_booking_completed_at on public.bookings;
create trigger drivehub_set_booking_completed_at
before update of status on public.bookings
for each row execute function public.drivehub_set_booking_completed_at();
