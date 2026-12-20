-- BoshUp! 0021: Penny (money) and the Gaffer (growth), the Growth plan's advisors.
-- advisor_notes keeps every note they wrote, with the figures it was written from,
-- so any note can be checked later. advisor_actions logs the owner's Approve / Not now.
-- Also: the usual costs of each service (for profit per job), VAT registered, the
-- tax-pot percentage, and questions asked to an advisor.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

alter table public.services add column if not exists typical_cost_pence integer check (typical_cost_pence is null or typical_cost_pence >= 0);
alter table public.businesses add column if not exists vat_registered boolean not null default false;
alter table public.businesses add column if not exists tax_pot_pct integer check (tax_pot_pct is null or tax_pot_pct between 1 and 60);

create table if not exists public.advisor_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  advisor text not null check (advisor in ('penny', 'gaffer')),
  body text not null,
  by_ai boolean not null default false,
  check_note text,
  facts jsonb not null default '{}'::jsonb,
  question text,
  created_at timestamptz not null default now()
);
alter table public.advisor_notes add column if not exists question text;
create index if not exists advisor_notes_business_idx on public.advisor_notes (business_id, created_at desc);

create table if not exists public.advisor_actions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  advisor text not null check (advisor in ('penny', 'gaffer')),
  suggestion_key text not null,
  title text,
  decision text not null check (decision in ('approved', 'dismissed')),
  result text,
  actor uuid,
  created_at timestamptz not null default now()
);
create index if not exists advisor_actions_business_idx on public.advisor_actions (business_id, created_at desc);

-- Members can read them; only the server writes.
alter table public.advisor_notes enable row level security;
alter table public.advisor_actions enable row level security;
drop policy if exists "members read advisor notes" on public.advisor_notes;
create policy "members read advisor notes" on public.advisor_notes for select using (public.is_member(business_id));
drop policy if exists "members read advisor actions" on public.advisor_actions;
create policy "members read advisor actions" on public.advisor_actions for select using (public.is_member(business_id));

commit;

notify pgrst, 'reload schema';
