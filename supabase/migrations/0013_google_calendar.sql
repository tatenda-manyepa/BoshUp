-- BoshUp! 0013: Google Calendar. Bookings appear in the owner's Google Calendar,
-- and anything already in that calendar is treated as busy when Jo offers times.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

-- One linked Google account per business (the owner's). Tokens are server-only:
-- RLS is on with no policies, so the app's signed-in users can't read them.
create table if not exists public.google_calendar_links (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  google_email text,
  calendar_id text not null default 'primary',
  refresh_token text not null,
  access_token text,
  access_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_error text
);
alter table public.google_calendar_links enable row level security;

alter table public.bookings add column if not exists google_event_id text;
alter table public.bookings add column if not exists google_synced_start timestamptz;

commit;

notify pgrst, 'reload schema';
