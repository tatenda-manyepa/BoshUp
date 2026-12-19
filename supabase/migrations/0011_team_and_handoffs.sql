-- BoshUp! 0011: team members, passing jobs on, and a diary lane for each person.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it.
-- Safe to run again.

begin;

-- 1. Team members: a name to show, and who's the owner.
alter table public.business_members add column if not exists display_name text;

create or replace function public.is_owner(bid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.business_members
    where business_id = bid and user_id = auth.uid() and role = 'owner'
  );
$$;

-- Only owners change the business itself (staff can still see it).
drop policy if exists "members update business" on public.businesses;
drop policy if exists "owners update business" on public.businesses;
create policy "owners update business" on public.businesses
  for update using (public.is_owner(id)) with check (public.is_owner(id));

-- 2. Invites: a link the owner sends; the server checks and accepts it.
create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null,
  display_name text,
  token text not null unique,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);
create index if not exists team_invites_business_idx on public.team_invites (business_id);
alter table public.team_invites enable row level security;
drop policy if exists "owners read invites" on public.team_invites;
create policy "owners read invites" on public.team_invites
  for select using (public.is_owner(business_id));

-- 3. Passing jobs on: to a team member, or to someone outside BoshUp!.
alter table public.bookings add column if not exists assigned_to uuid references auth.users(id) on delete set null;
alter table public.bookings add column if not exists sub_name text;
alter table public.bookings add column if not exists sub_phone text;
alter table public.bookings add column if not exists handoff_note text;
alter table public.bookings add column if not exists handoff_token text unique;
alter table public.bookings add column if not exists handoff_status text
  check (handoff_status in ('sent', 'accepted', 'declined'));
alter table public.bookings add column if not exists handoff_at timestamptz;
create index if not exists bookings_assigned_idx on public.bookings (assigned_to) where assigned_to is not null;

-- 4. Each person has their own diary lane. Jobs nobody has been given are the
--    owner's (that's where Jo books). Jobs passed outside BoshUp! never clash.
alter table public.bookings drop constraint if exists bookings_no_overlap;
alter table public.bookings add constraint bookings_no_overlap exclude using gist (
  business_id with =,
  (case when sub_name is not null then 'sub:' || id::text else coalesce(assigned_to::text, 'main') end) with =,
  tstzrange(starts_at, ends_at, '[)') with &&
) where (status in ('pending', 'confirmed'));

commit;

notify pgrst, 'reload schema';
