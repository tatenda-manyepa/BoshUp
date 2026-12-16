-- BoshUp! Phase 1 foundations: billing, business checks, saved photos and
-- voice notes, and per-trade automations switched on by default.
-- Run once in the Supabase SQL Editor, after 0004_reminders.sql and BEFORE
-- uploading the new code. Safe to run again.

begin;

-- 1. Billing (Stripe). Only the server changes these, never a signed-in owner.
alter table public.businesses add column if not exists stripe_customer_id text unique;
alter table public.businesses add column if not exists stripe_subscription_id text;
alter table public.businesses add column if not exists subscription_status text;   -- Stripe's status: active, past_due, canceled…
alter table public.businesses add column if not exists current_period_end timestamptz;
alter table public.businesses add column if not exists cancel_at_period_end boolean not null default false;

-- 2. Business checks at sign-up.
--    legal_type: sole_trader, partnership or limited.
alter table public.businesses add column if not exists legal_type text;
alter table public.businesses drop constraint if exists businesses_legal_type_check;
alter table public.businesses
  add constraint businesses_legal_type_check check (legal_type is null or legal_type in ('sole_trader', 'partnership', 'limited'));
alter table public.businesses add column if not exists company_number text;
alter table public.businesses add column if not exists company_name text;
alter table public.businesses add column if not exists company_status text;
alter table public.businesses add column if not exists company_checked_at timestamptz;
alter table public.businesses add column if not exists owner_mobile_verified_at timestamptz;

-- 3. Automations, all on by default. The words come from the trade picked at
--    sign-up (src/lib/trade-defaults.ts) and owners can edit them in Settings.
alter table public.businesses add column if not exists checklist_enabled boolean not null default true;
alter table public.businesses add column if not exists feedback_enabled boolean not null default true;
alter table public.businesses add column if not exists aftercare_enabled boolean not null default true;
alter table public.businesses add column if not exists reminder_note text;
alter table public.businesses add column if not exists job_checklist text[];
alter table public.businesses add column if not exists feedback_questions text[];
alter table public.businesses add column if not exists aftercare_message text;

-- 4. Protect billing and check fields from owners editing them directly.
--    If the owner changes their mobile, it needs checking again.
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

-- 5. Each connected WhatsApp account gets its own booking_reminder template.
--    Meta's review status: PENDING, APPROVED, REJECTED (or ERROR: why).
alter table public.whatsapp_accounts add column if not exists reminder_template_status text;

-- 6. Stripe sends each event at least once; remember which ones we handled.
create table if not exists public.stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;  -- server only, no policies on purpose

commit;

-- 7. Photos, voice notes, videos and documents customers send on WhatsApp.
--    Private bucket; files sit under <business id>/<conversation id>/.
insert into storage.buckets (id, name, public, file_size_limit)
values ('message-media', 'message-media', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "members read message media" on storage.objects;
create policy "members read message media" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'message-media'
    and public.is_member(((storage.foldername(name))[1])::uuid)
  );
