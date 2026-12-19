-- BoshUp! 0014: quick sign-up for invited team members, and sending jobs
-- passed outside BoshUp! automatically (email now, WhatsApp once connected).
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it.
-- Safe to run again (run it again if you ran an earlier copy).

begin;

-- 1. Joining from an invite: the email code that proves it's them, and their mobile.
alter table public.team_invites add column if not exists phone text;
alter table public.team_invites add column if not exists code_hash text;
alter table public.team_invites add column if not exists code_sent_at timestamptz;
alter table public.team_invites add column if not exists code_attempts int not null default 0;
-- Invite by mobile, email or both (one is needed), and the code can go by email or text.
alter table public.team_invites alter column email drop not null;
alter table public.team_invites add column if not exists code_channel text;
alter table public.team_invites add column if not exists code_to text;
alter table public.team_invites drop constraint if exists team_invites_contact_check;
alter table public.team_invites add constraint team_invites_contact_check check (email is not null or phone is not null);
alter table public.business_members add column if not exists phone text;

-- 2. Passing a job outside BoshUp!: their email too, and how it was sent.
alter table public.bookings add column if not exists sub_email text;
alter table public.bookings add column if not exists handoff_sent_via text;

-- 3. The job-offer WhatsApp template, created on each business's own account.
alter table public.whatsapp_accounts add column if not exists handoff_template_status text;

commit;

notify pgrst, 'reload schema';
