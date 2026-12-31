-- The booking API uses the service role to read blackout dates while checking
-- availability. RLS is bypassed by that role, but table privileges are still
-- required for PostgREST queries.
grant select on public.vehicle_blackout_dates to service_role;
