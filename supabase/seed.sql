insert into public.service_tiers (
  tier_type, name, description, base_daily_rate_kobo,
  requires_driver_license, includes_security_detail, is_active
)
values
  (
    'chauffeur',
    'Chauffeur-Driven Rentals',
    'Vetted driver for airport runs, business travel, and daily city movement.',
    4500000,
    false,
    false,
    true
  ),
  (
    'self_drive',
    'Self-Drive Rentals',
    'Verified daily and weekly rentals for eligible drivers.',
    4000000,
    true,
    false,
    true
  ),
  (
    'escort_convoy',
    'Escort & Convoy Services',
    'Coordinated security escort and VIP convoy services across Ondo State.',
    12000000,
    false,
    true,
    true
  )
on conflict (tier_type) do update set
  name = excluded.name,
  description = excluded.description,
  base_daily_rate_kobo = excluded.base_daily_rate_kobo,
  requires_driver_license = excluded.requires_driver_license,
  includes_security_detail = excluded.includes_security_detail,
  is_active = excluded.is_active;

insert into public.fleet_partners (
  company_name, contact_name, phone, email, is_verified, city
)
values
  ('Akure Prime Fleet Ltd', 'Akure Fleet Desk', '+2348000000101', 'fleet.akure@example.com', true, 'Akure'),
  ('Ondo City Mobility Ltd', 'Ondo City Fleet Desk', '+2348000000202', 'fleet.ondo@example.com', true, 'Ondo City')
on conflict (email) do update set
  company_name = excluded.company_name,
  contact_name = excluded.contact_name,
  phone = excluded.phone,
  is_verified = excluded.is_verified,
  city = excluded.city;

insert into public.vehicles (
  partner_id, name, category, allowed_tiers, daily_rate_kobo,
  plate_number, home_zone, is_verified, is_available
)
values
  ((select id from public.fleet_partners where email = 'fleet.akure@example.com'), 'Toyota Camry 2020', 'standard_sedan', array['chauffeur', 'self_drive']::public.service_tier_type[], 4500000, 'AKR-201-CAM', 'akure_alagbaka', true, true),
  ((select id from public.fleet_partners where email = 'fleet.akure@example.com'), 'Toyota Corolla 2022', 'standard_sedan', array['chauffeur', 'self_drive']::public.service_tier_type[], 4000000, 'AKR-222-COR', 'akure_airport', true, true),
  ((select id from public.fleet_partners where email = 'fleet.akure@example.com'), 'Honda Accord 2023', 'executive_sedan', array['chauffeur', 'self_drive']::public.service_tier_type[], 7000000, 'AKR-423-ACC', 'akure_alagbaka', true, true),
  ((select id from public.fleet_partners where email = 'fleet.akure@example.com'), 'Toyota Highlander 2021', 'suv', array['chauffeur', 'self_drive']::public.service_tier_type[], 8500000, 'AKR-321-HIG', 'akure_airport', true, true),
  ((select id from public.fleet_partners where email = 'fleet.akure@example.com'), 'Lexus LX 570 2022', 'luxury_suv', array['chauffeur', 'escort_convoy']::public.service_tier_type[], 16000000, 'AKR-522-LX5', 'akure_alagbaka', true, true),
  ((select id from public.fleet_partners where email = 'fleet.ondo@example.com'), 'Toyota Camry 2022 Executive', 'executive_sedan', array['chauffeur', 'self_drive']::public.service_tier_type[], 6500000, 'OND-222-EXE', 'ondo_city_yaba', true, true),
  ((select id from public.fleet_partners where email = 'fleet.ondo@example.com'), 'Toyota Prado TXL 2023', 'luxury_suv', array['chauffeur', 'escort_convoy']::public.service_tier_type[], 15000000, 'OND-323-PRD', 'ondo_city_oka', true, true),
  ((select id from public.fleet_partners where email = 'fleet.ondo@example.com'), 'Toyota Hilux 2024 Escort', 'escort_hilux', array['escort_convoy']::public.service_tier_type[], 11000000, 'OND-424-HLX', 'ondo_city_yaba', true, true)
on conflict (plate_number) do update set
  partner_id = excluded.partner_id,
  name = excluded.name,
  category = excluded.category,
  allowed_tiers = excluded.allowed_tiers,
  daily_rate_kobo = excluded.daily_rate_kobo,
  home_zone = excluded.home_zone,
  is_verified = excluded.is_verified,
  is_available = excluded.is_available;
