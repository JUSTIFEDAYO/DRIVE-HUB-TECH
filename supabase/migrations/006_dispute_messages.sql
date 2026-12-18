-- 006_dispute_messages.sql
-- Enhances dispute_messages for two-way support & file attachments and creates
-- the dispute-attachments storage bucket + RLS policies.

create table if not exists public.dispute_messages (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.disputes(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  message text not null,
  evidence_url text,
  created_at timestamptz not null default now()
);

alter table public.dispute_messages
  add column if not exists sender_role text default 'user',
  add column if not exists attachment_url text,
  add column if not exists attachment_name text,
  add column if not exists attachment_type text;

create index if not exists idx_dispute_messages_dispute_created_asc
  on public.dispute_messages(dispute_id, created_at asc);

alter table public.dispute_messages enable row level security;

drop policy if exists "Admins manage dispute messages" on public.dispute_messages;
create policy "Admins manage dispute messages"
  on public.dispute_messages for all
  using (public.drivehub_is_admin())
  with check (public.drivehub_is_admin());

drop policy if exists "Dispute participants read messages" on public.dispute_messages;
create policy "Dispute participants read messages"
  on public.dispute_messages for select
  using (
    exists (
      select 1 from public.disputes d
      where d.id = dispute_messages.dispute_id
        and (d.opened_by = auth.uid() or d.against_user_id = auth.uid())
    )
  );

drop policy if exists "Dispute participants insert messages" on public.dispute_messages;
create policy "Dispute participants insert messages"
  on public.dispute_messages for insert
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.disputes d
      where d.id = dispute_messages.dispute_id
        and (d.opened_by = auth.uid() or d.against_user_id = auth.uid())
    )
  );

insert into storage.buckets (id, name, public)
values ('dispute-attachments', 'dispute-attachments', true)
on conflict (id) do nothing;

drop policy if exists "Authenticated upload dispute attachments" on storage.objects;
create policy "Authenticated upload dispute attachments"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'dispute-attachments');

drop policy if exists "Public read dispute attachments" on storage.objects;
create policy "Public read dispute attachments"
  on storage.objects for select
  using (bucket_id = 'dispute-attachments');
