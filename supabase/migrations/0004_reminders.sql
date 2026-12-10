-- BoshUp! appointment reminders (the day before)
-- Run once in the Supabase SQL Editor, after 0003_trades_and_work_mode.sql.
--
-- BEFORE running this:
--   1. Make up a long random secret (a password manager can generate one).
--   2. Netlify > Site configuration > Environment variables: add CRON_SECRET
--      with that value, then redeploy.
--   3. Supabase > Project Settings > Vault: add a secret named
--      boshup_cron_secret with the SAME value.
--   Never paste the secret into chats or documents.

begin;

-- 1. Owners can switch reminders off in Settings (on by default).
alter table public.businesses add column if not exists reminders_enabled boolean not null default true;

-- 2. What happened to each booking's reminder: sent, off, no_number,
--    not_connected, no_template or failed. Null = not yet due.
alter table public.bookings add column if not exists reminder_status text;
alter table public.bookings add column if not exists reminder_sent_at timestamptz;
create index if not exists bookings_reminder_due_idx
  on public.bookings (starts_at) where status = 'confirmed' and reminder_status is null;

-- Bookings that already happened don't need a reminder.
update public.bookings set reminder_status = 'past' where starts_at < now() and reminder_status is null;

commit;

-- 3. Every 15 minutes, ask the app to send any reminders that are due.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('boshup-reminders') where exists (select 1 from cron.job where jobname = 'boshup-reminders');
select cron.schedule(
  'boshup-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://boshup.kai-teq.com/api/cron/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'boshup_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
