-- BoshUp! 0020: answers from the AI assistant that were wrong or nearly wrong.
-- Owners flag them from a chat ("Wrong answer?"), and the fact check records the
-- replies it had to stop. KAI-TEQ reviews them in /admin to improve the assistant.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

create table if not exists public.ai_flags (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  source text not null check (source in ('owner', 'fact_check')),
  message_body text,
  note text,
  flagged_by uuid,
  status text not null default 'new' check (status in ('new', 'fixed', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
-- One flag per message (fact-check rows have no message, and nulls never clash).
create unique index if not exists ai_flags_message_idx on public.ai_flags (message_id);
create index if not exists ai_flags_new_idx on public.ai_flags (created_at desc) where status = 'new';

-- Members can see their own business's flags; only the server writes them.
alter table public.ai_flags enable row level security;
drop policy if exists "members read ai flags" on public.ai_flags;
create policy "members read ai flags" on public.ai_flags for select using (public.is_member(business_id));

commit;

notify pgrst, 'reload schema';
