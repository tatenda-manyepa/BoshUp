-- BoshUp! 0019: a private "Add to my calendar" link per person, so their jobs show in
-- Apple Calendar, Outlook, Samsung and others. Only the server reads or writes it.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

alter table public.business_members add column if not exists calendar_token text;
create unique index if not exists business_members_calendar_token_idx on public.business_members (calendar_token) where calendar_token is not null;

commit;

notify pgrst, 'reload schema';
