-- 005_broadcast_messages.sql
-- Adds admin broadcast_messages table for targeting customers, partners, or both.

create table if not exists public.broadcast_messages (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete restrict,
  audience text not null check (audience in ('customers', 'partners', 'both')),
  subject text not null,
  body text not null,
  recipient_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_broadcast_messages_created on public.broadcast_messages(created_at desc);

alter table public.broadcast_messages enable row level security;

create policy "Admin read broadcast messages"
  on public.broadcast_messages for select
  using (public.drivehub_is_admin());
