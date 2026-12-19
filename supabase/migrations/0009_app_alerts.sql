-- BoshUp! owner alerts in the app (phone notifications), and texting the
-- business number made optional.
-- Run once in the Supabase SQL Editor, after 0008_after_job_and_owner_whatsapp.sql
-- and BEFORE uploading the new code. Safe to run again.

begin;

-- 1. Each phone or computer an owner turned alerts on for.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_business_idx on public.push_subscriptions (business_id);

-- Owners can see their own devices. Only the server (secret key) writes them.
alter table public.push_subscriptions enable row level security;
drop policy if exists "members read own push devices" on public.push_subscriptions;
create policy "members read own push devices" on public.push_subscriptions
  for select to authenticated
  using (user_id = auth.uid() and public.is_member(business_id));

-- 2. Texting their own business number to talk to Jo is off unless the owner
--    switches it on (it only works when their mobile isn't the business number).
alter table public.businesses add column if not exists owner_whatsapp_chat boolean not null default false;

commit;
