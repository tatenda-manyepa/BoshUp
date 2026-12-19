-- BoshUp! 0010: let owners choose their assistant's face.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it.
-- 'jo' is Jo's photo; the others are illustrated faces in public/avatars/.

alter table public.businesses
  add column if not exists agent_avatar text not null default 'jo';

alter table public.businesses drop constraint if exists businesses_agent_avatar_check;
alter table public.businesses
  add constraint businesses_agent_avatar_check check (agent_avatar ~ '^[a-z0-9-]{1,20}$');
