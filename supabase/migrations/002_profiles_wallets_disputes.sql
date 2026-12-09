-- Add account, partner ownership, payout, and dispute support without
-- replacing vehicles.partner_id (which existing bookings use to join
-- fleet_partners) or the existing vehicle_category enum.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  role text not null default 'user',
  verification_status text not null default 'unverified',
  kyc_doc_url text,
  business_name text,
  is_suspended boolean not null default false,
  rejection_reason text,
  created_at timestamptz not null default now(),
  constraint profiles_role_check check (role in ('user', 'partner', 'admin')),
  constraint profiles_verification_status_check check (
    verification_status in ('unverified', 'pending', 'verified', 'rejected')
  )
);

alter table public.fleet_partners
  add column profile_id uuid unique references public.profiles(id) on delete set null;

-- Keep the legacy fleet_partners FK intact. This link maps a signed-in partner
-- profile to its existing fleet-partner row and keeps booking joins unchanged.
alter table public.vehicles
  add column caution_deposit numeric(14, 2) not null default 0 check (caution_deposit >= 0),
  add column chauffeur_daily_rate numeric(14, 2) not null default 0 check (chauffeur_daily_rate >= 0),
  add column transmission text,
  add column location text,
  add column images text[] not null default '{}',
  add column rejection_reason text;
alter table public.vehicles alter column is_verified set default false;

-- Keep the current enum values while making category text-backed for future
-- catalog additions. The check preserves the categories consumed by this app.
alter table public.vehicles alter column category type text using category::text;
alter table public.vehicles
  add constraint vehicles_category_check check (
    category in ('standard_sedan', 'executive_sedan', 'suv', 'luxury_suv', 'escort_hilux')
  );

-- Seed inventory is intentionally public and remains visible after rollout.
update public.vehicles
   set is_verified = true
 where plate_number in (
   'AKR-201-CAM', 'AKR-222-COR', 'AKR-423-ACC', 'AKR-321-HIG',
   'AKR-522-LX5', 'OND-222-EXE', 'OND-323-PRD', 'OND-424-HLX'
 );

alter table public.bookings
  add column customer_id uuid references public.profiles(id) on delete set null;
update public.bookings b
   set customer_id = p.id
  from public.profiles p
 where b.customer_id is null
   and lower(b.customer_email) = lower(p.email);

create table public.partner_wallets (
  partner_id uuid primary key references public.profiles(id) on delete cascade,
  available_balance numeric(14, 2) not null default 0 check (available_balance >= 0),
  pending_balance numeric(14, 2) not null default 0 check (pending_balance >= 0),
  bank_code text,
  account_number text,
  account_name text,
  recipient_code text,
  updated_at timestamptz not null default now()
);

create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.profiles(id) on delete restrict,
  amount numeric(14, 2) not null check (amount > 0),
  status text not null default 'pending',
  admin_note text,
  paystack_transfer_ref text unique,
  created_at timestamptz not null default now(),
  constraint withdrawals_status_check check (status in ('pending', 'approved', 'paid', 'rejected'))
);

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  opened_by uuid not null references public.profiles(id) on delete restrict,
  against_user_id uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  status text not null default 'open',
  resolution_note text,
  created_at timestamptz not null default now(),
  constraint disputes_status_check check (
    status in ('open', 'under_review', 'resolved_refund', 'resolved_release')
  ),
  constraint disputes_distinct_participants check (against_user_id <> opened_by)
);

create table public.dispute_messages (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.disputes(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  message text not null,
  evidence_url text,
  created_at timestamptz not null default now()
);

create index idx_fleet_partners_profile_id on public.fleet_partners(profile_id);
create index idx_vehicles_profile_partner on public.fleet_partners(profile_id, id);
create index idx_bookings_customer_id on public.bookings(customer_id);
create index idx_withdrawals_partner_created on public.withdrawals(partner_id, created_at desc);
create index idx_withdrawals_status_created on public.withdrawals(status, created_at desc);
create index idx_disputes_booking_id on public.disputes(booking_id);
create index idx_disputes_participants on public.disputes(opened_by, against_user_id);
create index idx_dispute_messages_dispute_created on public.dispute_messages(dispute_id, created_at);

create or replace function public.drivehub_profile_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.role from public.profiles p
   where p.id = auth.uid() and not p.is_suspended
$$;

create or replace function public.drivehub_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(public.drivehub_profile_role() = 'admin', false)
$$;

create or replace function public.drivehub_is_booking_party(target_booking_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.bookings b
      left join public.vehicles v on v.id = b.vehicle_id
      left join public.fleet_partners fp on fp.id = v.partner_id
      left join public.profiles customer on lower(customer.email) = lower(b.customer_email)
     where b.id = target_booking_id
       and (customer.id = target_user_id or fp.profile_id = target_user_id)
  )
$$;

revoke all on function public.drivehub_profile_role() from public;
revoke all on function public.drivehub_is_admin() from public;
revoke all on function public.drivehub_is_booking_party(uuid, uuid) from public;
grant execute on function public.drivehub_profile_role() to anon, authenticated;
grant execute on function public.drivehub_is_admin() to anon, authenticated;
grant execute on function public.drivehub_is_booking_party(uuid, uuid) to authenticated;

create or replace function public.drivehub_sync_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform set_config('drivehub.profile_sync', 'on', true);
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  perform set_config('drivehub.profile_sync', 'off', true);
  return new;
end;
$$;

create trigger drivehub_create_profile_after_signup
after insert on auth.users
for each row execute function public.drivehub_sync_profile();

create trigger drivehub_sync_profile_email
after update of email on auth.users
for each row when (old.email is distinct from new.email)
execute function public.drivehub_sync_profile();

insert into public.profiles (id, email)
select u.id, u.email from auth.users u
on conflict (id) do update set email = excluded.email;

-- A profile owner may submit KYC and business details, but cannot grant
-- themselves a role, verification, or suspension change.
create or replace function public.drivehub_protect_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if current_setting('drivehub.profile_sync', true) = 'on' then
    return new;
  end if;
  if auth.uid() is not null and not public.drivehub_is_admin() then
    if tg_op = 'INSERT' then
      if new.id <> auth.uid() or new.role <> 'user' or new.verification_status <> 'unverified'
         or new.is_suspended or new.rejection_reason is not null then
        raise exception 'Only admins may assign profile roles or verification state';
      end if;
    else
      if new.id <> old.id or new.email is distinct from old.email
         or new.created_at is distinct from old.created_at
         or new.role is distinct from old.role
         or new.is_suspended is distinct from old.is_suspended
         or new.rejection_reason is distinct from old.rejection_reason
         or (new.verification_status is distinct from old.verification_status
             and not (old.verification_status in ('unverified', 'rejected') and new.verification_status = 'pending')) then
        raise exception 'Only admins may change protected profile fields';
      end if;
      if new.kyc_doc_url is not null
         and new.kyc_doc_url not like 'kyc-docs/' || auth.uid()::text || '/%' then
        raise exception 'KYC document must be stored in the profile owner folder';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger drivehub_protect_profile_fields
before insert or update on public.profiles
for each row execute function public.drivehub_protect_profile();

create or replace function public.drivehub_create_partner_wallet()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.role = 'partner' then
    insert into public.partner_wallets (partner_id)
    values (new.id)
    on conflict (partner_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger drivehub_create_wallet_for_partner
after insert or update of role on public.profiles
for each row execute function public.drivehub_create_partner_wallet();

-- Link new bookings to an existing profile by email without changing the
-- current API payload or Paystack webhook contract.
create or replace function public.drivehub_link_booking_customer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.customer_id is null then
    select p.id into new.customer_id
      from public.profiles p
     where lower(p.email) = lower(new.customer_email)
     limit 1;
  end if;
  return new;
end;
$$;

create trigger drivehub_link_booking_customer
before insert on public.bookings
for each row execute function public.drivehub_link_booking_customer();

-- Keep wallet balances server-managed. Partners may only edit payout details.
create or replace function public.drivehub_protect_wallet()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and not public.drivehub_is_admin() then
    if new.partner_id <> old.partner_id
       or new.available_balance is distinct from old.available_balance
       or new.pending_balance is distinct from old.pending_balance
       or new.recipient_code is distinct from old.recipient_code then
      raise exception 'Only admins and server processes may change wallet balances or recipient codes';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger drivehub_protect_wallet_fields
before update on public.partner_wallets
for each row execute function public.drivehub_protect_wallet();

-- Reserve an available balance atomically when a withdrawal is requested, and
-- release it on rejection or complete the debit when a transfer is marked paid.
create or replace function public.drivehub_apply_withdrawal_balance()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'New withdrawals must be pending';
    end if;
    update public.partner_wallets
       set available_balance = available_balance - new.amount,
           pending_balance = pending_balance + new.amount,
           updated_at = now()
     where partner_id = new.partner_id and available_balance >= new.amount;
    if not found then
      raise exception 'Insufficient available wallet balance';
    end if;
    return new;
  end if;

  if new.partner_id <> old.partner_id or new.amount is distinct from old.amount then
    raise exception 'Withdrawal owner and amount are immutable';
  end if;
  if old.status in ('paid', 'rejected') then
    raise exception 'Completed withdrawals cannot be changed';
  end if;

  if new.status = 'rejected' and old.status in ('pending', 'approved') then
    update public.partner_wallets
       set available_balance = available_balance + old.amount,
           pending_balance = pending_balance - old.amount,
           updated_at = now()
     where partner_id = old.partner_id and pending_balance >= old.amount;
    if not found then raise exception 'Wallet pending balance is inconsistent'; end if;
  elsif new.status = 'paid' and old.status = 'approved' then
    update public.partner_wallets
       set pending_balance = pending_balance - old.amount,
           updated_at = now()
     where partner_id = old.partner_id and pending_balance >= old.amount;
    if not found then raise exception 'Wallet pending balance is inconsistent'; end if;
  elsif not (old.status = 'pending' and new.status = 'approved') then
    raise exception 'Invalid withdrawal status transition';
  end if;
  return new;
end;
$$;

create trigger drivehub_apply_withdrawal_balance
before insert or update on public.withdrawals
for each row execute function public.drivehub_apply_withdrawal_balance();

create or replace function public.drivehub_protect_vehicle_verification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and not public.drivehub_is_admin() then
    new.is_verified := false;
    new.rejection_reason := null;
  end if;
  return new;
end;
$$;

create trigger drivehub_protect_vehicle_verification
before insert or update on public.vehicles
for each row execute function public.drivehub_protect_vehicle_verification();

alter table public.profiles enable row level security;
alter table public.partner_wallets enable row level security;
alter table public.withdrawals enable row level security;
alter table public.disputes enable row level security;
alter table public.dispute_messages enable row level security;

drop policy if exists "Public can read verified vehicles from verified partners" on public.vehicles;
create policy "Anonymous users read verified available vehicles"
  on public.vehicles for select to anon
  using (
    is_verified and is_available and exists (
      select 1 from public.fleet_partners fp
       where fp.id = vehicles.partner_id and fp.is_verified
    )
  );
create policy "Authenticated users read verified vehicles"
  on public.vehicles for select to authenticated
  using (is_verified);
create policy "Partners manage their own vehicles"
  on public.vehicles for all to authenticated
  using (
    exists (
      select 1 from public.fleet_partners fp
       where fp.id = vehicles.partner_id and fp.profile_id = auth.uid()
    )
    and public.drivehub_profile_role() = 'partner'
  )
  with check (
    exists (
      select 1 from public.fleet_partners fp
       where fp.id = vehicles.partner_id and fp.profile_id = auth.uid()
    )
    and public.drivehub_profile_role() = 'partner'
    and not is_verified
  );
create policy "Admins manage all vehicles"
  on public.vehicles for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

create policy "Users read own profile"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.drivehub_is_admin());
create policy "Users manage own profile and admins manage all profiles"
  on public.profiles for update to authenticated
  using (id = auth.uid() or public.drivehub_is_admin())
  with check (id = auth.uid() or public.drivehub_is_admin());
create policy "Admins insert profiles"
  on public.profiles for insert to authenticated
  with check (public.drivehub_is_admin());
create policy "Admins delete profiles"
  on public.profiles for delete to authenticated
  using (public.drivehub_is_admin());
create policy "Admins manage fleet partner verification"
  on public.fleet_partners for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());
create policy "Partners read their linked fleet partner record"
  on public.fleet_partners for select to authenticated
  using (profile_id = auth.uid() and public.drivehub_profile_role() = 'partner');

create policy "Partners read own wallet"
  on public.partner_wallets for select to authenticated
  using (partner_id = auth.uid() or public.drivehub_is_admin());
create policy "Partners update own payout details"
  on public.partner_wallets for update to authenticated
  using (partner_id = auth.uid() and public.drivehub_profile_role() = 'partner')
  with check (partner_id = auth.uid() and public.drivehub_profile_role() = 'partner');
create policy "Admins manage wallets"
  on public.partner_wallets for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

create policy "Partners request and read own withdrawals"
  on public.withdrawals for select to authenticated
  using (partner_id = auth.uid() or public.drivehub_is_admin());
create policy "Partners request withdrawals from available balance"
  on public.withdrawals for insert to authenticated
  with check (
    partner_id = auth.uid()
    and public.drivehub_profile_role() = 'partner'
    and status = 'pending'
    and admin_note is null
    and paystack_transfer_ref is null
  );
create policy "Admins manage withdrawals"
  on public.withdrawals for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

create policy "Participants and admins read disputes"
  on public.disputes for select to authenticated
  using (opened_by = auth.uid() or against_user_id = auth.uid() or public.drivehub_is_admin());
create policy "Booking parties open disputes"
  on public.disputes for insert to authenticated
  with check (
    opened_by = auth.uid()
    and public.drivehub_is_booking_party(booking_id, auth.uid())
    and public.drivehub_is_booking_party(booking_id, against_user_id)
  );
create policy "Admins manage disputes"
  on public.disputes for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

create policy "Participants and admins read dispute messages"
  on public.dispute_messages for select to authenticated
  using (
    public.drivehub_is_admin()
    or exists (
      select 1 from public.disputes d
       where d.id = dispute_messages.dispute_id
         and (d.opened_by = auth.uid() or d.against_user_id = auth.uid())
    )
  );
create policy "Participants reply to open disputes"
  on public.dispute_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.disputes d
       where d.id = dispute_messages.dispute_id
         and d.status in ('open', 'under_review')
         and (d.opened_by = auth.uid() or d.against_user_id = auth.uid())
    )
  );
create policy "Admins manage dispute messages"
  on public.dispute_messages for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

create policy "Customers and partners read own bookings"
  on public.bookings for select to authenticated
  using (
    customer_id = auth.uid()
    or lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or exists (
      select 1 from public.vehicles v
      join public.fleet_partners fp on fp.id = v.partner_id
       where v.id = bookings.vehicle_id and fp.profile_id = auth.uid()
    )
    or public.drivehub_is_admin()
  );
create policy "Customers cancel own pending bookings"
  on public.bookings for update to authenticated
  using (
    status = 'pending'
    and (customer_id = auth.uid() or lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  )
  with check (status = 'cancelled');

revoke all on public.profiles, public.partner_wallets, public.withdrawals,
  public.disputes, public.dispute_messages from anon;
revoke all on public.profiles, public.partner_wallets, public.withdrawals,
  public.disputes, public.dispute_messages from authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.vehicles to authenticated;
grant select, insert, update, delete on public.fleet_partners to authenticated;
grant select, insert, update, delete on public.partner_wallets to authenticated;
grant select, insert, update, delete on public.withdrawals to authenticated;
grant select, insert, update, delete on public.disputes to authenticated;
grant select, insert, update, delete on public.dispute_messages to authenticated;
grant update (status) on public.bookings to authenticated;
grant all on public.profiles, public.fleet_partners, public.vehicles,
  public.partner_wallets, public.withdrawals, public.disputes,
  public.dispute_messages to service_role;

insert into public.partner_wallets (partner_id)
select p.id from public.profiles p where p.role = 'partner'
on conflict (partner_id) do nothing;

insert into storage.buckets (id, name, public)
values ('vehicle-images', 'vehicle-images', true), ('kyc-docs', 'kyc-docs', false)
on conflict (id) do update set public = excluded.public;

create policy "Public reads vehicle images"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'vehicle-images');
create policy "Partners upload vehicle images to their folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'vehicle-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.drivehub_profile_role() = 'partner'
    and exists (select 1 from public.fleet_partners fp where fp.profile_id = auth.uid())
  );
create policy "Partners update their vehicle images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'vehicle-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.drivehub_profile_role() = 'partner'
  )
  with check (
    bucket_id = 'vehicle-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.drivehub_profile_role() = 'partner'
  );
create policy "Partners delete their vehicle images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'vehicle-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.drivehub_profile_role() = 'partner'
  );
create policy "Admins manage vehicle images"
  on storage.objects for all to authenticated
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

create policy "Owners and admins read KYC documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'kyc-docs'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.drivehub_is_admin())
  );
create policy "Owners upload KYC documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'kyc-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.drivehub_profile_role() in ('user', 'partner')
  );
create policy "Owners update KYC documents"
  on storage.objects for update to authenticated
  using (bucket_id = 'kyc-docs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'kyc-docs' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Owners delete KYC documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'kyc-docs'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.drivehub_is_admin())
  );
create policy "Admins manage KYC documents"
  on storage.objects for all to authenticated
  using (bucket_id = 'kyc-docs' and public.drivehub_is_admin())
  with check (bucket_id = 'kyc-docs' and public.drivehub_is_admin());
