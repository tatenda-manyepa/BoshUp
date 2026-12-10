-- BoshUp! trades, "where do you work", the trade wish-list and the 7-day trial
-- Run once in the Supabase SQL Editor, after 0002_boshup_rebrand.sql.
-- Safe to run again.

begin;

-- 1. The trade each business picked or typed at sign-up (e.g. "Tiler").
--    business_type stays as the starter template it was set up from.
alter table public.businesses add column if not exists trade text;

-- 2. Where they work: they go to customers, customers come to them, or both.
alter table public.businesses add column if not exists work_mode text not null default 'mobile';
alter table public.businesses drop constraint if exists businesses_work_mode_check;
alter table public.businesses
  add constraint businesses_work_mode_check check (work_mode in ('mobile', 'premises', 'both'));
-- Existing businesses that don't travel are "customers come to me".
update public.businesses set work_mode = 'premises' where travel_radius_miles = 0 and work_mode = 'mobile';

-- 3. Trades people typed that weren't in our list. Set approved = true on a
--    row (Table Editor) and it appears in the sign-up list for everyone.
create table if not exists public.trade_suggestions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,          -- lower-case, for matching
  times_used integer not null default 1,
  approved boolean not null default false,
  first_business_id uuid references public.businesses(id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);

-- Only the server (secret key) reads and writes this table.
alter table public.trade_suggestions enable row level security;

-- Count a typed trade: add it, or bump its count if someone typed it before.
create or replace function public.record_trade_suggestion(p_name text, p_business uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.trade_suggestions (name, name_key, first_business_id)
  values (trim(p_name), lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')), p_business)
  on conflict (name_key) do update
    set times_used = public.trade_suggestions.times_used + 1,
        last_used_at = now();
$$;
revoke all on function public.record_trade_suggestion(text, uuid) from public, anon, authenticated;

-- 4. The 7-day free trial counts from created_at, so owners mustn't be able
--    to change it (same protection as plan and first_booking_at).
create or replace function public.protect_business_fields()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.plan := 'trial';
      new.first_booking_at := null;
      new.created_at := now();
    else
      new.plan := old.plan;
      new.first_booking_at := old.first_booking_at;
      new.owner_id := old.owner_id;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end;
$$;

commit;
