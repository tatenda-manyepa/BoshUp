-- BoshUp! 0024: JobQuote. A customer sends photos on WhatsApp, BoshUp! drafts a quote
-- from the owner's own prices, and nothing goes out until the owner approves it.
-- Run this in Supabase (SQL editor) AFTER 0022_launch_hardening.sql and BEFORE uploading
-- the code that uses it. Safe to run again.

begin;

-- 1. Settings: on by default (Pro, Growth and the trial), how long a quote stands, and a
--    standard line for every quote ("Materials included", "50% on the day"...).
alter table public.businesses add column if not exists quotes_enabled boolean not null default true;
alter table public.businesses add column if not exists quote_valid_days integer not null default 30;
alter table public.businesses drop constraint if exists businesses_quote_valid_days_check;
alter table public.businesses add constraint businesses_quote_valid_days_check check (quote_valid_days between 1 and 180);
alter table public.businesses add column if not exists quote_note text;

-- 2. Extra prices used only for quotes, on top of the services (per hour, per m2, per item...).
create table if not exists public.quote_prices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  unit text not null default 'each',
  price_pence integer not null check (price_pence between 1 and 2500000),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists quote_prices_business_idx on public.quote_prices (business_id, sort);

-- 3. The quotes. lines is what the customer sees: [{name, unit, qty, unit_pence, ...}].
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  service_id uuid references public.services(id) on delete set null,
  number integer,
  token text not null unique,
  status text not null default 'drafting'
    check (status in ('drafting', 'draft', 'sent', 'accepted', 'declined', 'dismissed', 'replaced')),
  is_test boolean not null default false,
  title text,
  request text,
  postcode text,
  photos jsonb not null default '[]'::jsonb,
  lines jsonb not null default '[]'::jsonb,
  total_pence integer,
  duration_minutes integer check (duration_minutes is null or duration_minutes between 5 and 1440),
  note text,
  -- For the owner only: what to check before sending.
  checks jsonb not null default '[]'::jsonb,
  by_ai boolean not null default false,
  -- Goes up on every change, so the owner approves (and the customer accepts) exactly what they saw.
  version integer not null default 1,
  attempts integer not null default 0,
  draft_started_at timestamptz,
  edited_at timestamptz,
  drafted_at timestamptz,
  nudged_at timestamptz,
  valid_until timestamptz,
  sent_at timestamptz,
  sent_how text check (sent_how in ('sent', 'manual')),
  responded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists quotes_business_idx on public.quotes (business_id, created_at desc);
create index if not exists quotes_conversation_idx on public.quotes (conversation_id) where conversation_id is not null;
create index if not exists quotes_waiting_idx on public.quotes (created_at) where status in ('drafting', 'draft');
create unique index if not exists quotes_number_idx on public.quotes (business_id, number);
-- One quote being prepared per chat, so two photos arriving together never make two quotes.
create unique index if not exists quotes_one_open_idx on public.quotes (conversation_id) where status in ('drafting', 'draft');

-- Quote numbers count up for each business: 1, 2, 3...
create or replace function public.set_quote_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.number is null then
    perform pg_advisory_xact_lock(hashtext('quote:' || new.business_id::text));
    select coalesce(max(number), 0) + 1 into new.number from public.quotes where business_id = new.business_id;
  end if;
  return new;
end $$;
drop trigger if exists quotes_set_number on public.quotes;
create trigger quotes_set_number before insert on public.quotes for each row execute function public.set_quote_number();

-- 4. A booking made from an accepted quote remembers it, so "Job done" asks for the quoted price.
alter table public.bookings add column if not exists quote_id uuid references public.quotes(id) on delete set null;
alter table public.bookings add column if not exists quoted_pence integer;
create index if not exists bookings_quote_idx on public.bookings (quote_id) where quote_id is not null;

-- 5. Prices are the owner's business: team members don't see them. Only the server writes quotes.
alter table public.quotes enable row level security;
alter table public.quote_prices enable row level security;
drop policy if exists "owners read quotes" on public.quotes;
create policy "owners read quotes" on public.quotes for select using (public.is_owner(business_id));
drop policy if exists "owners manage quote prices" on public.quote_prices;
create policy "owners manage quote prices" on public.quote_prices
  for all using (public.is_owner(business_id)) with check (public.is_owner(business_id));

commit;

notify pgrst, 'reload schema';
