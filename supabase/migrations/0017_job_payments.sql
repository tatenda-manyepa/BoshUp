-- BoshUp! 0017: getting paid in full. Services can be paid in full when booking, and
-- after the job the owner taps "Job done, get paid",
-- BoshUp! sends the customer a payment link (Stripe, straight to the trader's own
-- account) or the owner marks it paid in cash or by bank transfer.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

alter table public.bookings add column if not exists payment_status text not null default 'none';
alter table public.bookings drop constraint if exists bookings_payment_status_check;
alter table public.bookings add constraint bookings_payment_status_check check (payment_status in ('none', 'requested', 'paid'));
-- What's asked for after the job (the balance, after any deposit).
alter table public.bookings add column if not exists amount_due_pence integer;
-- What was actually paid for the balance, and how: card, cash, bank or other.
alter table public.bookings add column if not exists paid_pence integer;
alter table public.bookings add column if not exists payment_method text;
alter table public.bookings add column if not exists paid_at timestamptz;
-- The customer's payment link: /pay/<token> opens a fresh Stripe checkout each time it's needed.
alter table public.bookings add column if not exists payment_token text;
alter table public.bookings add column if not exists payment_session_id text;
alter table public.bookings add column if not exists payment_session_url text;
alter table public.bookings add column if not exists payment_session_at timestamptz;
alter table public.bookings add column if not exists payment_intent text;
-- Sent on WhatsApp ('sent') or left for the owner to send ('manual'); when; one reminder after 3 days.
alter table public.bookings add column if not exists payment_sent text;
alter table public.bookings add column if not exists payment_requested_at timestamptz;
alter table public.bookings add column if not exists payment_reminded_at timestamptz;

-- "Pay in full when booking" per service (uses the deposit link for the whole price).
alter table public.services add column if not exists pay_in_full boolean not null default false;
alter table public.bookings add column if not exists deposit_full boolean not null default false;

create unique index if not exists bookings_payment_token_idx on public.bookings (payment_token) where payment_token is not null;
create index if not exists bookings_payment_due_idx on public.bookings (payment_requested_at) where payment_status = 'requested';

commit;

notify pgrst, 'reload schema';
