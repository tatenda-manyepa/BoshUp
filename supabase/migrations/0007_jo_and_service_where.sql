-- BoshUp! assistant renamed to Jo, where each service happens, and Jo's
-- in-app chat with the owner.
-- Run once in the Supabase SQL Editor, after 0006_trust_and_safety.sql.
-- Safe to run again.

begin;

-- 1. The assistant is called Jo, on WhatsApp and in the app.
alter table public.businesses alter column agent_name set default 'Jo';
update public.businesses set agent_name = 'Jo' where agent_name in ('BoshUp!', 'BoshUp', 'Onnie');

-- 2. Where each service happens, for businesses that work both ways:
--    'any'      = Jo asks the customer (come to the business, or a visit)
--    'customer' = always a visit to the customer's address
--    'business' = the customer always comes to the business
alter table public.services add column if not exists location text not null default 'any';
alter table public.services drop constraint if exists services_location_check;
alter table public.services
  add constraint services_location_check check (location in ('any', 'customer', 'business'));

-- 3. The owner's chat with Jo inside the app (one thread per person per business).
create table if not exists public.jo_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists jo_messages_thread_idx on public.jo_messages (business_id, user_id, created_at);

-- Members can read their own chat with Jo. Only the server (secret key) writes it.
alter table public.jo_messages enable row level security;
drop policy if exists "members read own jo chat" on public.jo_messages;
create policy "members read own jo chat" on public.jo_messages
  for select to authenticated
  using (user_id = auth.uid() and public.is_member(business_id));

commit;
