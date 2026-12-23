-- BoshUp! 0025: call answering. Calls the owner can't pick up are diverted to their
-- BoshUp! number: the assistant answers and books (Pro, Growth and the trial), or the
-- caller gets a message back (every plan, and when the month's minutes are used up).
-- Run this in Supabase (SQL editor) AFTER 0024_jobquote.sql and BEFORE uploading the
-- code that uses it. Safe to run again.

begin;

-- 1. One phone number per business. Nobody needs to know it: calls are diverted to it.
create table if not exists public.phone_lines (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  number text not null unique,
  twilio_sid text not null,
  -- The assistant answers. Off means every missed call just gets a message back.
  ai_on boolean not null default true,
  voice_id text,
  voice_name text,
  -- The first call that came through: proof the divert works.
  first_call_at timestamptz,
  -- The last minutes warning sent, e.g. "2027-01:80".
  minutes_alert text,
  -- Set when the plan ends. The number is given up 30 days later.
  ending_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2. Every call that reached BoshUp!.
create table if not exists public.voice_calls (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  twilio_call_sid text not null unique,
  retell_call_id text unique,
  conversation_id uuid references public.conversations(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  caller text,
  mode text not null check (mode in ('ai', 'text_back')),
  status text not null default 'live' check (status in ('live', 'done')),
  -- The owner trying it out from their own mobile.
  is_test boolean not null default false,
  -- The plan at the time, so minutes used in the free trial don't count against a paid plan.
  plan text not null,
  seconds integer not null default 0,
  -- What the assistant did: [{kind, booking_id}].
  actions jsonb not null default '[]'::jsonb,
  summary text,
  -- How the caller was messaged afterwards.
  followup text check (followup in ('whatsapp', 'sms', 'none')),
  -- Prices or times said on the call that BoshUp! couldn't match to real data.
  check_note text,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists voice_calls_business_idx on public.voice_calls (business_id, started_at desc);
create index if not exists voice_calls_live_idx on public.voice_calls (started_at) where status = 'live';

-- 3. The phone assistant's ID at Retell, made once by the app.
create table if not exists public.voice_setup (
  key text primary key,
  agent_id text not null,
  llm_id text not null,
  created_at timestamptz not null default now()
);

-- 4. The team can see calls and the number; only the server writes them.
alter table public.phone_lines enable row level security;
alter table public.voice_calls enable row level security;
alter table public.voice_setup enable row level security;  -- server only, no policies on purpose
drop policy if exists "members read phone line" on public.phone_lines;
create policy "members read phone line" on public.phone_lines for select using (public.is_member(business_id));
drop policy if exists "members read calls" on public.voice_calls;
create policy "members read calls" on public.voice_calls for select using (public.is_member(business_id));

commit;

notify pgrst, 'reload schema';
