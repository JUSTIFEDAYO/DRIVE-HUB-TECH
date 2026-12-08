create extension if not exists pgcrypto;

create type public.service_tier_type as enum (
  'chauffeur',
  'self_drive',
  'escort_convoy'
);

create type public.vehicle_category as enum (
  'standard_sedan',
  'executive_sedan',
  'suv',
  'luxury_suv',
  'escort_hilux'
);

create type public.booking_status as enum (
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled'
);

create type public.payment_status as enum (
  'unpaid',
  'paid',
  'failed',
  'refunded'
);

create type public.city_zone as enum (
  'akure_alagbaka',
  'akure_ijapo',
  'akure_oba_adesida',
  'akure_airport',
  'ondo_city_yaba',
  'ondo_city_oka',
  'ondo_city_unimed'
);

create table public.fleet_partners (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text not null,
  phone text not null,
  email text not null unique,
  is_verified boolean not null default false,
  city text not null check (city in ('Akure', 'Ondo City')),
  created_at timestamptz not null default now()
);

create table public.service_tiers (
  id uuid primary key default gen_random_uuid(),
  tier_type public.service_tier_type not null unique,
  name text not null,
  description text not null,
  base_daily_rate_kobo bigint not null check (base_daily_rate_kobo > 0),
  requires_driver_license boolean not null default false,
  includes_security_detail boolean not null default false,
  is_active boolean not null default true
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.fleet_partners(id) on delete restrict,
  name text not null,
  category public.vehicle_category not null,
  allowed_tiers public.service_tier_type[] not null,
  daily_rate_kobo bigint not null check (daily_rate_kobo > 0),
  plate_number text not null unique,
  home_zone public.city_zone not null,
  is_verified boolean not null default false,
  is_available boolean not null default true,
  image_url text,
  created_at timestamptz not null default now(),
  constraint vehicles_allowed_tiers_nonempty check (cardinality(allowed_tiers) > 0)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_reference text not null unique,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  service_tier public.service_tier_type not null,
  vehicle_id uuid not null references public.vehicles(id) on delete restrict,
  pickup_zone public.city_zone not null,
  dropoff_zone public.city_zone not null,
  start_date date not null,
  end_date date not null,
  days_count integer not null check (days_count >= 1),
  addons jsonb not null default '[]'::jsonb check (jsonb_typeof(addons) = 'array'),
  subtotal_kobo bigint not null check (subtotal_kobo > 0),
  intercity_surcharge_kobo bigint not null default 0 check (intercity_surcharge_kobo >= 0),
  addons_total_kobo bigint not null default 0 check (addons_total_kobo >= 0),
  total_kobo bigint not null check (total_kobo > 0),
  status public.booking_status not null default 'pending',
  payment_status public.payment_status not null default 'unpaid',
  paystack_reference text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint bookings_date_order check (end_date >= start_date)
);

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'paystack',
  event_id text not null unique,
  event_type text not null,
  payload jsonb not null,
  processed_at timestamptz not null default now()
);

create index idx_fleet_partners_city on public.fleet_partners(city);
create index idx_service_tiers_active on public.service_tiers(is_active);
create index idx_vehicles_partner_id on public.vehicles(partner_id);
create index idx_vehicles_home_zone on public.vehicles(home_zone);
create index idx_vehicles_category on public.vehicles(category);
create index idx_vehicles_available_verified on public.vehicles(is_available, is_verified);
create index idx_bookings_customer_email on public.bookings(customer_email);
create index idx_bookings_vehicle_id on public.bookings(vehicle_id);
create index idx_bookings_status_created_at on public.bookings(status, created_at desc);
create index idx_webhook_events_processed_at on public.webhook_events(processed_at desc);

-- Recalculate all client-supplied price fields from trusted vehicle data. This
-- keeps direct public booking inserts from setting their own rental total.
create or replace function public.set_authoritative_booking_price()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_daily_rate_kobo bigint;
  v_base_total numeric;
  v_weekly_discount numeric := 0;
  v_intercity_surcharge bigint := 0;
  v_addons_total numeric := 0;
  v_clean_addons jsonb;
  v_days_count integer;
  v_max_safe_integer constant numeric := 9007199254740991;
begin
  if new.end_date < new.start_date then
    raise exception 'end_date cannot be earlier than start_date';
  end if;
  if new.addons is null or jsonb_typeof(new.addons) <> 'array' then
    raise exception 'addons must be a JSON array';
  end if;
  if new.status <> 'pending' or new.payment_status <> 'unpaid' or new.paid_at is not null then
    raise exception 'new bookings must be pending and unpaid';
  end if;

  select v.daily_rate_kobo
    into v_daily_rate_kobo
    from public.vehicles v
    join public.fleet_partners p on p.id = v.partner_id
   where v.id = new.vehicle_id
     and v.is_verified
     and v.is_available
     and p.is_verified
     and new.service_tier = any(v.allowed_tiers);
  if not found then
    raise exception 'vehicle is unavailable, unverified, or does not support this service tier';
  end if;

  v_days_count := new.end_date - new.start_date + 1;
  v_base_total := v_daily_rate_kobo::numeric * v_days_count;
  if new.service_tier = 'self_drive' and v_days_count >= 7 then
    v_weekly_discount := floor(v_base_total / 10);
  end if;

  if (left(new.pickup_zone::text, 6) = 'akure_' and left(new.dropoff_zone::text, 10) = 'ondo_city_')
     or (left(new.pickup_zone::text, 10) = 'ondo_city_' and left(new.dropoff_zone::text, 6) = 'akure_') then
    v_intercity_surcharge := 2500000;
  end if;

  if exists (
    select 1
      from jsonb_array_elements_text(new.addons) as addon(code)
     where addon.code not in ('airport_meet_greet', 'extra_security_detail', 'child_seat', 'fuel_full_tank')
  ) then
    raise exception 'addons contains an unknown add-on code';
  end if;

  select coalesce(sum(case addon.code
      when 'airport_meet_greet' then 500000
      when 'extra_security_detail' then 2000000
      when 'child_seat' then 300000
      when 'fuel_full_tank' then 2500000
      else 0
    end), 0),
    coalesce(jsonb_agg(to_jsonb(addon.code) order by addon.code), '[]'::jsonb)
    into v_addons_total, v_clean_addons
    from (
      select distinct code
        from jsonb_array_elements_text(new.addons) as requested(code)
    ) as addon;

  if v_base_total > v_max_safe_integer
     or v_base_total - v_weekly_discount + v_intercity_surcharge + v_addons_total > v_max_safe_integer then
    raise exception 'booking total exceeds the supported integer-kobo range';
  end if;

  new.days_count := v_days_count;
  new.addons := v_clean_addons;
  new.subtotal_kobo := v_base_total::bigint;
  new.intercity_surcharge_kobo := v_intercity_surcharge;
  new.addons_total_kobo := v_addons_total::bigint;
  new.total_kobo := (v_base_total - v_weekly_discount + v_intercity_surcharge + v_addons_total)::bigint;
  new.status := 'pending';
  new.payment_status := 'unpaid';
  new.paid_at := null;
  return new;
end;
$$;

create trigger bookings_set_authoritative_price
before insert on public.bookings
for each row execute function public.set_authoritative_booking_price();

alter table public.fleet_partners enable row level security;
alter table public.service_tiers enable row level security;
alter table public.vehicles enable row level security;
alter table public.bookings enable row level security;
alter table public.webhook_events enable row level security;

create policy "Public can read verified fleet partners"
  on public.fleet_partners for select to anon, authenticated
  using (is_verified = true);
create policy "Service role manages fleet partners"
  on public.fleet_partners for all to service_role
  using (true) with check (true);

create policy "Public can read active service tiers"
  on public.service_tiers for select to anon, authenticated
  using (is_active = true);
create policy "Service role manages service tiers"
  on public.service_tiers for all to service_role
  using (true) with check (true);

create policy "Public can read verified vehicles from verified partners"
  on public.vehicles for select to anon, authenticated
  using (
    is_verified = true
    and exists (
      select 1 from public.fleet_partners p
       where p.id = vehicles.partner_id and p.is_verified = true
    )
  );
create policy "Service role manages vehicles"
  on public.vehicles for all to service_role
  using (true) with check (true);

create policy "Public can create pending unpaid bookings"
  on public.bookings for insert to anon, authenticated
  with check (status = 'pending' and payment_status = 'unpaid' and paid_at is null);
create policy "Bookings can be read by booking reference or owner email"
  on public.bookings for select to anon, authenticated
  using (
    booking_reference = coalesce(
      nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-booking-reference',
      ''
    )
    or (
      auth.uid() is not null
      and customer_email = auth.jwt() ->> 'email'
    )
  );
create policy "Service role manages bookings"
  on public.bookings for all to service_role
  using (true) with check (true);

create policy "Service role manages webhook events"
  on public.webhook_events for all to service_role
  using (true) with check (true);

revoke all on public.fleet_partners, public.service_tiers, public.vehicles,
  public.bookings, public.webhook_events from anon, authenticated;
grant select on public.fleet_partners, public.service_tiers, public.vehicles to anon, authenticated;
grant select, insert on public.bookings to anon, authenticated;
grant all on public.fleet_partners, public.service_tiers, public.vehicles,
  public.bookings, public.webhook_events to service_role;

-- The webhook event insert and booking fulfillment share one transaction.
-- A duplicate event returns without touching its booking a second time.
create or replace function public.process_paystack_webhook(
  p_event_id text,
  p_event_type text,
  p_payload jsonb,
  p_paystack_reference text,
  p_amount_kobo bigint
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted_count integer;
begin
  insert into public.webhook_events (event_id, event_type, payload)
  values (p_event_id, p_event_type, p_payload)
  on conflict (event_id) do nothing;
  get diagnostics v_inserted_count = row_count;

  if v_inserted_count = 0 then
    return 'duplicate';
  end if;

  if p_event_type = 'charge.success' then
    update public.bookings
       set status = 'confirmed',
           payment_status = 'paid',
           paid_at = coalesce(paid_at, now())
     where paystack_reference = p_paystack_reference
       and total_kobo = p_amount_kobo
       and status in ('pending', 'confirmed')
       and payment_status in ('unpaid', 'paid');
    if not found then
      raise exception 'booking reference or amount did not match';
    end if;
  end if;

  return 'processed';
end;
$$;

revoke all on function public.process_paystack_webhook(text, text, jsonb, text, bigint)
  from public, anon, authenticated;
grant execute on function public.process_paystack_webhook(text, text, jsonb, text, bigint)
  to service_role;
