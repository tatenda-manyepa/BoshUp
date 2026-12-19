-- BoshUp! 0012: deposits through Stripe Connect. The money goes straight to the
-- trader's own Stripe account; KAI-TEQ never holds it.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

-- The trader's own Stripe account. Only the server writes this.
create table if not exists public.stripe_connect_accounts (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  account_id text not null unique,
  charges_enabled boolean not null default false,
  details_submitted boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.stripe_connect_accounts enable row level security;
drop policy if exists "members read connect account" on public.stripe_connect_accounts;
create policy "members read connect account" on public.stripe_connect_accounts
  for select using (public.is_member(business_id));

-- Each booking's deposit link and payment.
alter table public.bookings add column if not exists deposit_pence integer;
alter table public.bookings add column if not exists deposit_session_id text;
alter table public.bookings add column if not exists deposit_url text;
alter table public.bookings add column if not exists deposit_payment_intent text;
alter table public.bookings add column if not exists deposit_paid_at timestamptz;
create index if not exists bookings_deposit_session_idx on public.bookings (deposit_session_id) where deposit_session_id is not null;

commit;

notify pgrst, 'reload schema';
