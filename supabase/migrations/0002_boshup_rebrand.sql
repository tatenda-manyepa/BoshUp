-- BoshUp! rebrand (replaces the old "Onnie" name)
-- Run once in the Supabase SQL Editor, after 0001_onnie_init.sql.
-- Safe to run again: every step only changes rows that still say Onnie.

begin;

-- 1. Assistant name: new businesses default to BoshUp!, and anyone still on
--    the old default is moved over. Custom names the owner chose are kept.
alter table public.businesses alter column agent_name set default 'BoshUp!';
update public.businesses set agent_name = 'BoshUp!' where agent_name = 'Onnie';

-- 2. Plan: the paid starter plan was called 'onnie'. It is now 'starter'.
alter table public.businesses drop constraint if exists businesses_plan_check;
update public.businesses set plan = 'starter' where plan = 'onnie';
alter table public.businesses
  add constraint businesses_plan_check
  check (plan in ('trial', 'starter', 'pro', 'growth', 'cancelled'));

commit;
