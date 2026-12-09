-- BoshUp! Supabase setup (9 Dec 2026)
-- Paste all of this into a NEW query in the Supabase SQL Editor and click Run ONCE.
-- Part 1 removes the 6 empty leftover tables that were not from the BoshUp! repo.
-- Part 2 is supabase/migrations/0001_onnie_init.sql from the repo, unchanged.

-- ---------------------------------------------------------------------------
-- Part 1: remove leftover tables
-- ---------------------------------------------------------------------------
drop table if exists
  public.usage_events,
  public.subscriptions,
  public.integrations,
  public.background_tasks,
  public.business_members,
  public.businesses
cascade;

-- ---------------------------------------------------------------------------
-- Part 2: 0001_onnie_init.sql
-- ---------------------------------------------------------------------------
-- Onnie: initial schema
-- Every business-owned row carries business_id and is protected by row-level
-- security (RLS) through public.is_member(). Server code that must act for a
-- business without a signed-in user (webhooks, the AI agent) uses the secret
-- key, which bypasses RLS.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------------
-- Businesses and members
-- ---------------------------------------------------------------------------
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  business_type text not null default 'other',
  owner_name text,
  owner_mobile text,                      -- E.164, e.g. +447700900123
  timezone text not null default 'Europe/London',
  home_postcode text,
  home_lat double precision,
  home_lng double precision,
  travel_radius_miles integer not null default 10 check (travel_radius_miles between 0 and 200),
  buffer_minutes integer not null default 15 check (buffer_minutes between 0 and 240),
  min_notice_hours integer not null default 2 check (min_notice_hours between 0 and 336),
  max_days_ahead integer not null default 28 check (max_days_ahead between 1 and 365),
  slot_step_minutes integer not null default 30 check (slot_step_minutes in (15, 30, 60)),
  booking_mode text not null default 'approve' check (booking_mode in ('approve', 'auto')),
  agent_enabled boolean not null default true,
  agent_name text not null default 'Onnie',
  faqs text,
  cancellation_policy text,
  plan text not null default 'trial' check (plan in ('trial', 'onnie', 'pro', 'growth', 'cancelled')),
  first_booking_at timestamptz,           -- trial clock: 30 days start here
  onboarding_complete boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create or replace function public.is_member(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_members
    where business_id = bid and user_id = auth.uid()
  );
$$;

create or replace function public.add_owner_as_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict do nothing;
  return new;
end;
$$;

create trigger businesses_add_owner
after insert on public.businesses
for each row execute function public.add_owner_as_member();

-- Billing fields can only be changed by server code (secret key), never by a
-- signed-in owner calling the API directly.
create or replace function public.protect_business_fields()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.plan := 'trial';
      new.first_booking_at := null;
    else
      new.plan := old.plan;
      new.first_booking_at := old.first_booking_at;
      new.owner_id := old.owner_id;
    end if;
  end if;
  return new;
end;
$$;

create trigger businesses_protect_fields
before insert or update on public.businesses
for each row execute function public.protect_business_fields();

-- ---------------------------------------------------------------------------
-- What the business sells and when it works
-- ---------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text,
  duration_minutes integer not null default 60 check (duration_minutes between 5 and 1440),
  price_from_pence integer check (price_from_pence >= 0),
  price_to_pence integer check (price_to_pence >= 0),
  price_note text,                        -- e.g. "plus parts", "per hour"
  deposit_pence integer not null default 0 check (deposit_pence >= 0),
  questions text[] not null default '{}', -- what the agent must ask before booking
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index services_business_idx on public.services (business_id);

-- ISO weekday: 1 = Monday ... 7 = Sunday. Several rows per day = split shifts.
create table public.working_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index working_hours_business_idx on public.working_hours (business_id);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text,
  check (ends_at > starts_at)
);
create index time_off_business_idx on public.time_off (business_id, starts_at);

-- ---------------------------------------------------------------------------
-- Customers, bookings
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text,
  phone text,                             -- E.164
  wa_id text,                             -- WhatsApp ID (digits)
  postcode text,
  address text,
  lat double precision,
  lng double precision,
  notes text,
  created_at timestamptz not null default now(),
  unique (business_id, phone)
);
create index customers_business_idx on public.customers (business_id);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  service_id uuid references public.services(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled', 'completed', 'no_show')),
  source text not null default 'manual'
    check (source in ('whatsapp', 'test', 'manual', 'sms', 'voice', 'web')),
  created_by text not null default 'owner' check (created_by in ('agent', 'owner')),
  postcode text,
  address text,
  lat double precision,
  lng double precision,
  job_details text,
  deposit_status text not null default 'none'
    check (deposit_status in ('none', 'requested', 'paid', 'refunded')),
  conversation_id uuid,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- No two live bookings for the same business may overlap, even if two
  -- customers try to grab the same slot at the same moment.
  constraint bookings_no_overlap exclude using gist (
    business_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('pending', 'confirmed'))
);
create index bookings_business_time_idx on public.bookings (business_id, starts_at);

-- ---------------------------------------------------------------------------
-- Conversations and messages (WhatsApp, the in-app test chat, later SMS/voice)
-- ---------------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  channel text not null check (channel in ('whatsapp', 'test', 'sms', 'voice')),
  external_id text not null,              -- wa_id for WhatsApp, a random id for tests
  agent_paused boolean not null default false,
  status text not null default 'open' check (status in ('open', 'needs_owner', 'closed')),
  last_message_at timestamptz not null default now(),
  last_inbound_at timestamptz,            -- WhatsApp 24-hour window starts here
  created_at timestamptz not null default now(),
  unique (business_id, channel, external_id)
);
create index conversations_business_idx on public.conversations (business_id, last_message_at desc);

alter table public.bookings
  add constraint bookings_conversation_fk
  foreign key (conversation_id) references public.conversations(id) on delete set null;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  author text not null check (author in ('customer', 'agent', 'owner', 'system')),
  body text not null default '',
  wa_message_id text unique,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.handovers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  reason text not null,
  summary text,
  urgent boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index handovers_business_idx on public.handovers (business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- WhatsApp connection. Tokens live in a separate table with RLS on and no
-- policies, so only server code with the secret key can read them.
-- ---------------------------------------------------------------------------
create table public.whatsapp_accounts (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  waba_id text,
  phone_number_id text not null unique,
  display_phone text,
  verified_name text,
  coexistence boolean not null default false,
  status text not null default 'connected' check (status in ('connected', 'error', 'disconnected')),
  last_error text,
  connected_at timestamptz not null default now()
);

create table public.whatsapp_secrets (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  access_token text not null,
  updated_at timestamptz not null default now()
);

create table public.webhook_events (
  id bigint generated always as identity primary key,
  provider text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.services enable row level security;
alter table public.working_hours enable row level security;
alter table public.time_off enable row level security;
alter table public.customers enable row level security;
alter table public.bookings enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.handovers enable row level security;
alter table public.whatsapp_accounts enable row level security;
alter table public.whatsapp_secrets enable row level security;  -- no policies on purpose
alter table public.webhook_events enable row level security;    -- no policies on purpose

create policy "members read business" on public.businesses
  for select using (public.is_member(id));
create policy "owner creates business" on public.businesses
  for insert with check (owner_id = auth.uid());
create policy "members update business" on public.businesses
  for update using (public.is_member(id)) with check (public.is_member(id));
create policy "owner deletes business" on public.businesses
  for delete using (owner_id = auth.uid());

create policy "members read membership" on public.business_members
  for select using (public.is_member(business_id));

do $$
declare t text;
begin
  foreach t in array array[
    'services', 'working_hours', 'time_off', 'customers', 'bookings',
    'conversations', 'messages', 'handovers'
  ]
  loop
    execute format(
      'create policy "members manage %1$s" on public.%1$I for all
         using (public.is_member(business_id))
         with check (public.is_member(business_id));', t);
  end loop;
end $$;

-- Owners can see their WhatsApp connection, but only the server changes it.
create policy "members read whatsapp account" on public.whatsapp_accounts
  for select using (public.is_member(business_id));
