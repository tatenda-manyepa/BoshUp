-- BoshUp! trust and safety: suspending a business, switching off its
-- WhatsApp, and "Report this business".
-- Run once in the Supabase SQL Editor, after 0005_phase1_foundations.sql and
-- BEFORE uploading the new code. Safe to run again.

begin;

-- 1. Switches only KAI-TEQ can flip. Owners can never change these.
--    whatsapp_off_at: BoshUp! stops answering and sending on the business's
--                     WhatsApp (bot replies, owner replies through BoshUp!,
--                     reminders). The owner can still log in.
--    suspended_at:    the whole account is suspended. WhatsApp is off too and
--                     the app shows only a "suspended" notice.
alter table public.businesses add column if not exists whatsapp_off_at timestamptz;
alter table public.businesses add column if not exists whatsapp_off_reason text;
alter table public.businesses add column if not exists suspended_at timestamptz;
alter table public.businesses add column if not exists suspended_reason text;

-- 2. Same protection as 0005, plus the new switches.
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
      new.stripe_customer_id := null;
      new.stripe_subscription_id := null;
      new.subscription_status := null;
      new.current_period_end := null;
      new.cancel_at_period_end := false;
      new.company_status := null;
      new.company_checked_at := null;
      new.owner_mobile_verified_at := null;
      new.whatsapp_off_at := null;
      new.whatsapp_off_reason := null;
      new.suspended_at := null;
      new.suspended_reason := null;
    else
      new.plan := old.plan;
      new.first_booking_at := old.first_booking_at;
      new.owner_id := old.owner_id;
      new.created_at := old.created_at;
      new.stripe_customer_id := old.stripe_customer_id;
      new.stripe_subscription_id := old.stripe_subscription_id;
      new.subscription_status := old.subscription_status;
      new.current_period_end := old.current_period_end;
      new.cancel_at_period_end := old.cancel_at_period_end;
      new.company_number := old.company_number;
      new.company_name := old.company_name;
      new.company_status := old.company_status;
      new.company_checked_at := old.company_checked_at;
      new.legal_type := old.legal_type;
      new.whatsapp_off_at := old.whatsapp_off_at;
      new.whatsapp_off_reason := old.whatsapp_off_reason;
      new.suspended_at := old.suspended_at;
      new.suspended_reason := old.suspended_reason;
      if new.owner_mobile is distinct from old.owner_mobile then
        new.owner_mobile_verified_at := null;
      else
        new.owner_mobile_verified_at := old.owner_mobile_verified_at;
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- 3. Reports from the public ("Report this business" at /report).
--    Server only: RLS on and no policies, so owners can't see or delete them.
create table if not exists public.business_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  business_name text,            -- as the reporter typed it
  business_phone text,           -- the WhatsApp number they were talking to
  reason text not null check (reason in ('fraud', 'deposit', 'no_show', 'impersonation', 'abuse', 'spam', 'other')),
  details text not null,
  reporter_name text,
  reporter_contact text,         -- email or phone, so KAI-TEQ can reply
  ip_hash text,                  -- for rate limiting only, never the raw IP
  status text not null default 'new' check (status in ('new', 'reviewing', 'actioned', 'closed')),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists business_reports_created_idx on public.business_reports (created_at desc);
create index if not exists business_reports_business_idx on public.business_reports (business_id);
create index if not exists business_reports_ip_idx on public.business_reports (ip_hash, created_at);
alter table public.business_reports enable row level security;  -- server only, no policies on purpose

-- 4. A record of every switch KAI-TEQ flips, and who flipped it. Server only.
create table if not exists public.business_admin_actions (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  action text not null check (action in ('whatsapp_off', 'whatsapp_on', 'suspend', 'reinstate')),
  reason text,
  report_id uuid references public.business_reports(id) on delete set null,
  actor text not null,           -- staff email, or 'sql' from the SQL Editor
  created_at timestamptz not null default now()
);
create index if not exists business_admin_actions_business_idx on public.business_admin_actions (business_id, created_at desc);
alter table public.business_admin_actions enable row level security;  -- server only, no policies on purpose

-- 5. Emergency switches for the SQL Editor, if the app's admin page is ever
--    out of reach. Examples:
--      select public.boshup_whatsapp_off('<business id>', 'Fraud report 17 Dec');
--      select public.boshup_suspend('<business id>', 'Took deposits, no work');
--      select public.boshup_reinstate('<business id>');
--    Find the id with:
--      select b.id, b.name, w.display_phone from businesses b
--      left join whatsapp_accounts w on w.business_id = b.id
--      where b.name ilike '%name%' or w.display_phone like '%7700%';
create or replace function public.boshup_whatsapp_off(p_business uuid, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  update public.businesses
     set whatsapp_off_at = coalesce(whatsapp_off_at, now()), whatsapp_off_reason = coalesce(p_reason, whatsapp_off_reason)
   where id = p_business;
  insert into public.business_admin_actions (business_id, action, reason, actor) values (p_business, 'whatsapp_off', p_reason, 'sql');
$$;

create or replace function public.boshup_suspend(p_business uuid, p_reason text default null)
returns void language sql security definer set search_path = public as $$
  update public.businesses
     set suspended_at = coalesce(suspended_at, now()), suspended_reason = coalesce(p_reason, suspended_reason),
         whatsapp_off_at = coalesce(whatsapp_off_at, now()), whatsapp_off_reason = coalesce(whatsapp_off_reason, p_reason)
   where id = p_business;
  insert into public.business_admin_actions (business_id, action, reason, actor) values (p_business, 'suspend', p_reason, 'sql');
$$;

create or replace function public.boshup_reinstate(p_business uuid)
returns void language sql security definer set search_path = public as $$
  update public.businesses
     set suspended_at = null, suspended_reason = null, whatsapp_off_at = null, whatsapp_off_reason = null
   where id = p_business;
  insert into public.business_admin_actions (business_id, action, actor) values (p_business, 'reinstate', 'sql');
$$;

revoke all on function public.boshup_whatsapp_off(uuid, text) from public, anon, authenticated;
revoke all on function public.boshup_suspend(uuid, text) from public, anon, authenticated;
revoke all on function public.boshup_reinstate(uuid) from public, anon, authenticated;

commit;
