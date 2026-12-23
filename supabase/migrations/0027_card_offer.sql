-- BoshUp! 0027: remembers when each business first picked a paid plan, so the free
-- business card offer (6 months from launch) can tell who joined in time.
-- Run this in Supabase (SQL editor) AFTER 0026_business_cards.sql and BEFORE uploading
-- the code that uses it. Safe to run again.

begin;

alter table public.businesses add column if not exists first_subscribed_at timestamptz;

-- Set once, by the database, whichever way the plan changes. Nobody can edit it, owners
-- included. The name sorts after the trigger that stops owners changing their own plan.
create or replace function public.set_first_subscribed_at() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.first_subscribed_at is not null then
    new.first_subscribed_at := old.first_subscribed_at;
  elsif new.plan in ('starter', 'pro', 'growth') then
    new.first_subscribed_at := now();
  else
    new.first_subscribed_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists zz_first_subscribed_at on public.businesses;
create trigger zz_first_subscribed_at before insert or update on public.businesses
  for each row execute function public.set_first_subscribed_at();

-- Anyone already on a plan joined before the offer ends (this fires the trigger above).
update public.businesses set plan = plan where plan in ('starter', 'pro', 'growth') and first_subscribed_at is null;

commit;

notify pgrst, 'reload schema';
