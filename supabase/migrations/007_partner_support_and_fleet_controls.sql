alter table public.vehicles
  add column if not exists is_suspended boolean not null default false;

create table if not exists public.partner_support_messages (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_role text not null check (sender_role in ('partner', 'admin')),
  message text not null check (char_length(message) between 1 and 2000),
  attachment_path text,
  attachment_name text,
  attachment_type text,
  created_at timestamptz not null default now()
);

create index if not exists idx_partner_support_messages_thread
  on public.partner_support_messages(partner_id, created_at asc);

alter table public.partner_support_messages enable row level security;
revoke all on public.partner_support_messages from anon, authenticated;
grant all on public.partner_support_messages to service_role;
grant select, insert, update, delete on public.promo_codes to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'partner-support',
  'partner-support',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;
