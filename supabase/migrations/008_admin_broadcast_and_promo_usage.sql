-- Repair broadcast table shape and grants, and add an atomic promo usage claim.

create table if not exists public.broadcast_messages (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete restrict,
  audience text not null check (audience in ('customers', 'partners', 'both')),
  subject text not null,
  body text not null,
  recipient_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.broadcast_messages
  add column if not exists admin_id uuid references public.profiles(id) on delete restrict,
  add column if not exists audience text not null default 'both',
  add column if not exists subject text not null default '',
  add column if not exists body text not null default '',
  add column if not exists recipient_count integer not null default 0,
  add column if not exists created_at timestamptz not null default now();

create index if not exists idx_broadcast_messages_created
  on public.broadcast_messages(created_at desc);

alter table public.broadcast_messages enable row level security;

drop policy if exists "Admin read broadcast messages" on public.broadcast_messages;
create policy "Admin read broadcast messages"
  on public.broadcast_messages for select
  to authenticated
  using (public.drivehub_is_admin());

drop policy if exists "Admin insert broadcast messages" on public.broadcast_messages;
create policy "Admin insert broadcast messages"
  on public.broadcast_messages for insert
  to authenticated
  with check (public.drivehub_is_admin());

revoke all on public.broadcast_messages from anon, authenticated;
grant select, insert on public.broadcast_messages to authenticated;
grant select, insert on public.broadcast_messages to service_role;
grant select, insert, update, delete on public.promo_codes to service_role;

create or replace function public.increment_promo_code_usage(p_promo_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  updated_id uuid;
begin
  update public.promo_codes
     set used_count = used_count + 1
   where id = p_promo_id
     and is_active
     and (expires_at is null or expires_at > now())
     and (max_uses is null or used_count < max_uses)
  returning id into updated_id;

  return updated_id is not null;
end;
$$;

revoke all on function public.increment_promo_code_usage(uuid) from public, anon, authenticated;
grant execute on function public.increment_promo_code_usage(uuid) to service_role;

notify pgrst, 'reload schema';
