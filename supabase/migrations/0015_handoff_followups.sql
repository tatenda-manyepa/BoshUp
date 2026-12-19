-- BoshUp! 0015: after a job is passed on, remind whoever's doing it the day
-- before, and tell the customer who's coming.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it.
-- Safe to run again.

begin;

-- How the owner chose to reach the person doing the job: whatsapp, text or email.
alter table public.bookings add column if not exists handoff_via text;
-- When they were reminded the day before.
alter table public.bookings add column if not exists sub_reminded_at timestamptz;
-- Telling the customer who's coming: pending, sent, off (owner chose not to),
-- or manual (no WhatsApp number connected, so the owner sends it).
alter table public.bookings add column if not exists customer_told text;

-- A team invite sent with the job: after they say yes, they're asked to join.
alter table public.bookings add column if not exists team_invite_id uuid references public.team_invites(id) on delete set null;

-- Approval status of each WhatsApp template on this account, by name.
alter table public.whatsapp_accounts add column if not exists template_statuses jsonb not null default '{}'::jsonb;

commit;

notify pgrst, 'reload schema';
