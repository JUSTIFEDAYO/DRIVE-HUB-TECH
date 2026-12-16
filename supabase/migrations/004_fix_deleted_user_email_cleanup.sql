-- 004_fix_deleted_user_email_cleanup.sql
-- Ensures deleting a user in auth.users cleanly removes dependent bookings,
-- vehicles, orphaned public.fleet_partners, and public.profiles rows so
-- re-signing up with the same email succeeds.

create or replace function public.drivehub_cleanup_deleted_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- 1. Remove bookings tied to vehicles owned by the partner
  delete from public.bookings
   where vehicle_id in (
     select v.id
       from public.vehicles v
       join public.fleet_partners fp on fp.id = v.partner_id
      where fp.profile_id = old.id
         or (old.email is not null and lower(fp.email) = lower(old.email))
   );

  -- 2. Remove vehicles owned by the partner
  delete from public.vehicles
   where partner_id in (
     select id
       from public.fleet_partners
      where profile_id = old.id
         or (old.email is not null and lower(email) = lower(old.email))
   );

  -- 3. Remove fleet_partners rows
  delete from public.fleet_partners
   where profile_id = old.id
      or (old.email is not null and lower(email) = lower(old.email));

  -- 4. Remove public.profiles rows
  delete from public.profiles
   where id = old.id
      or (old.email is not null and lower(email) = lower(old.email));

  return old;
end;
$$;

drop trigger if exists drivehub_cleanup_after_user_delete on auth.users;
create trigger drivehub_cleanup_after_user_delete
after delete on auth.users
for each row execute function public.drivehub_cleanup_deleted_user();

-- One-time cleanup: bookings tied to vehicles of orphaned fleet_partners rows
delete from public.bookings
 where vehicle_id in (
   select v.id
     from public.vehicles v
     join public.fleet_partners fp on fp.id = v.partner_id
    where fp.profile_id is null
      and not exists (
        select 1 from auth.users u where lower(u.email) = lower(fp.email)
      )
 );

-- One-time cleanup: vehicles tied to orphaned fleet_partners rows
delete from public.vehicles
 where partner_id in (
   select fp.id
     from public.fleet_partners fp
    where fp.profile_id is null
      and not exists (
        select 1 from auth.users u where lower(u.email) = lower(fp.email)
      )
 );

-- One-time cleanup: orphaned fleet_partners rows
delete from public.fleet_partners fp
 where fp.profile_id is null
   and not exists (
     select 1 from auth.users u where lower(u.email) = lower(fp.email)
   );

-- One-time cleanup: orphaned public.profiles rows
delete from public.profiles p
 where not exists (
   select 1 from auth.users u where u.id = p.id
 );
