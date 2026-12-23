-- BoshUp! launch hardening (22 Dec 2026)
-- Run once in the Supabase SQL Editor, after 0021_advisors.sql and BEFORE
-- uploading the new code. Safe to run again.

begin;

-- 1. Businesses are only created by the app's own sign-up (which checks the
--    mobile, postcode and Companies House), and never deleted from a browser:
--    deleting one would leave its Stripe plan running, and would restart the trial.
drop policy if exists "owner creates business" on public.businesses;
drop policy if exists "owner deletes business" on public.businesses;

-- 2. Services, prices, hours and time off: the whole team can see them, only
--    the owner can change them.
do $$
declare t text;
begin
  foreach t in array array['services', 'working_hours', 'time_off']
  loop
    execute format('drop policy if exists "members manage %1$s" on public.%1$I;', t);
    execute format('drop policy if exists "members read %1$s" on public.%1$I;', t);
    execute format('drop policy if exists "owners manage %1$s" on public.%1$I;', t);
    execute format('create policy "members read %1$s" on public.%1$I for select using (public.is_member(business_id));', t);
    execute format('create policy "owners manage %1$s" on public.%1$I for all using (public.is_owner(business_id)) with check (public.is_owner(business_id));', t);
  end loop;
end $$;

-- 3. When BoshUp! last emailed KAI-TEQ about each kind of problem (so a fault
--    sends one email an hour, not hundreds), and when the 15-minute job last ran.
create table if not exists public.system_status (
  key text primary key,
  at timestamptz not null default now(),
  count integer not null default 1,
  detail text
);
alter table public.system_status enable row level security;  -- server only, no policies on purpose

-- 4. Quick to find WhatsApp deliveries that never finished, and to clear old ones.
create index if not exists webhook_events_received_idx on public.webhook_events (received_at);

-- 5. Customers added by hand were saved as typed ("07700 900123"), which
--    WhatsApp can't send to. Put UK mobiles into the +44 form, unless that
--    customer already exists in it.
update public.customers c
   set phone = '+44' || substr(regexp_replace(c.phone, '\D', '', 'g'), 2)
 where regexp_replace(c.phone, '\D', '', 'g') ~ '^07\d{9}$'
   and c.phone !~ '^\+'
   and not exists (
     select 1 from public.customers o
      where o.business_id = c.business_id and o.id <> c.id
        and (o.phone = '+44' || substr(regexp_replace(c.phone, '\D', '', 'g'), 2)
             or regexp_replace(o.phone, '\D', '', 'g') = regexp_replace(c.phone, '\D', '', 'g'))
   );

commit;

notify pgrst, 'reload schema';
