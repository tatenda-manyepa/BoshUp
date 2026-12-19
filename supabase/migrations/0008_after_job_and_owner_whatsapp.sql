-- BoshUp! batch 1: after-job messages (checklist, feedback, aftercare),
-- customer opt-out, the owner running the diary by WhatsApp, and trades
-- on services for insights.
-- Run once in the Supabase SQL Editor, after 0007_jo_and_service_where.sql
-- and BEFORE uploading the new code. Safe to run again.

begin;

-- 1. What happened to each booking's owner checklist and customer follow-up
--    (aftercare + feedback): sent, off, opted_out, no_window, not_connected,
--    failed or past. Null = not yet due.
alter table public.bookings add column if not exists checklist_status text;
alter table public.bookings add column if not exists followup_status text;
alter table public.bookings add column if not exists followup_sent_at timestamptz;
-- Jobs already in the past don't need either.
update public.bookings set checklist_status = 'past' where starts_at < now() and checklist_status is null;
update public.bookings set followup_status = 'past' where ends_at < now() and followup_status is null;

-- 2. Customers who reply STOP get no reminders or follow-ups (START undoes it).
alter table public.customers add column if not exists opted_out_at timestamptz;

-- 3. Where happy customers leave a review, and when the owner last messaged
--    their business number (WhatsApp allows free replies for 24 hours).
alter table public.businesses add column if not exists google_review_url text;
alter table public.businesses add column if not exists owner_wa_last_inbound_at timestamptz;

-- The owner's WhatsApp messages to Jo are saved with their WhatsApp id, so
-- Meta's retries aren't answered twice.
alter table public.jo_messages add column if not exists wa_message_id text unique;

-- 4. Which trade each service belongs to, for "Insights by trade".
alter table public.services add column if not exists trade text;

-- 5. Customers' answers after a job.
create table if not exists public.job_feedback (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  rating integer check (rating between 1 and 5),
  answers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists job_feedback_business_idx on public.job_feedback (business_id, created_at desc);

-- Members can read their feedback. Only the server (secret key) writes it.
alter table public.job_feedback enable row level security;
drop policy if exists "members read feedback" on public.job_feedback;
create policy "members read feedback" on public.job_feedback
  for select to authenticated
  using (public.is_member(business_id));

commit;
