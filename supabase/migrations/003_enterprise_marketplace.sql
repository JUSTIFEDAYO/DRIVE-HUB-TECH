-- 003_enterprise_marketplace.sql
-- Adds platform commission, deposit lifecycle, chauffeur/blackout dates,
-- promo codes, reviews, and admin audit logs.

alter table public.bookings
  add column if not exists commission_rate numeric(5, 4) not null default 0.1500,
  add column if not exists commission_amount numeric(14, 2) not null default 0,
  add column if not exists partner_net_amount numeric(14, 2) not null default 0,
  add column if not exists deposit_status text not null default 'held',
  add column if not exists deposit_release_at timestamptz;

alter table public.bookings
  drop constraint if exists bookings_deposit_status_check;
alter table public.bookings
  add constraint bookings_deposit_status_check
  check (deposit_status in ('held', 'released', 'forfeited'));

alter table public.vehicles
  add column if not exists chauffeur_available boolean not null default true,
  add column if not exists chauffeur_daily_fee numeric(14, 2) not null default 0;

create table if not exists public.vehicle_blackout_dates (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint vehicle_blackout_dates_range_check check (end_date >= start_date)
);

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percentage', 'fixed_ngn')),
  discount_value numeric(14, 2) not null check (discount_value > 0),
  max_uses integer,
  used_count integer not null default 0,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  customer_id uuid references public.profiles(id) on delete set null,
  rating integer not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  constraint reviews_booking_unique unique (booking_id)
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_vehicle_blackout_dates_vehicle on public.vehicle_blackout_dates(vehicle_id, start_date, end_date);
create index if not exists idx_promo_codes_code on public.promo_codes(code);
create index if not exists idx_reviews_vehicle on public.reviews(vehicle_id, created_at desc);
create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs(created_at desc);
create index if not exists idx_bookings_deposit_release on public.bookings(status, deposit_status, deposit_release_at);

alter table public.vehicle_blackout_dates enable row level security;
alter table public.promo_codes enable row level security;
alter table public.reviews enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy "Public read vehicle blackout dates"
  on public.vehicle_blackout_dates for select
  using (true);

create policy "Public read active promo codes"
  on public.promo_codes for select
  using (is_active = true);

create policy "Public read reviews"
  on public.reviews for select
  using (true);

create policy "Admin read audit logs"
  on public.admin_audit_logs for select
  using (public.drivehub_is_admin());
