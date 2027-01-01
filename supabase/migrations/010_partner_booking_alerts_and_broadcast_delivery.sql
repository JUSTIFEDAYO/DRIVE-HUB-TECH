-- Persist partner booking alerts and allow each audience to read active broadcasts.

create table if not exists public.partner_booking_notifications (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.fleet_partners(id) on delete cascade,
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  customer_name text not null,
  vehicle_name text not null,
  pickup_date date not null,
  dropoff_date date not null,
  total_ngn numeric(14, 2) not null check (total_ngn >= 0),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_booking_notifications_inbox
  on public.partner_booking_notifications(partner_id, created_at desc);

alter table public.partner_booking_notifications enable row level security;
revoke all on public.partner_booking_notifications from anon, authenticated;
grant select, insert, update on public.partner_booking_notifications to service_role;

alter table public.broadcast_messages
  add column if not exists expires_at timestamptz;

alter table public.broadcast_messages
  drop constraint if exists broadcast_messages_audience_check;
alter table public.broadcast_messages
  add constraint broadcast_messages_audience_check
  check (audience in ('customers', 'partners', 'both', 'all'));

drop policy if exists "Recipients read active broadcasts" on public.broadcast_messages;
create policy "Recipients read active broadcasts"
  on public.broadcast_messages for select
  to authenticated
  using (
    (expires_at is null or expires_at > now())
    and (
      (audience = 'customers' and public.drivehub_profile_role() = 'user')
      or (audience = 'partners' and public.drivehub_profile_role() = 'partner')
      or (audience in ('both', 'all') and public.drivehub_profile_role() in ('user', 'partner'))
    )
  );

grant select on public.broadcast_messages to authenticated, service_role;
