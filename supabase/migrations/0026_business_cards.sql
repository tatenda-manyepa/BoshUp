-- BoshUp! 0026: the free digital business card. One per business: the owner's name,
-- contact details, a main picture (logo, photo of them, or their initials) and an
-- optional photo of their work. It opens at boshup.kai-teq.com/c/<token>.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

create table if not exists public.business_cards (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  -- Never changes, so QR codes and saved links keep working.
  token text not null unique,
  name text not null,
  role text,
  business_name text,
  tagline text,
  phone text,
  email text,
  picture text not null default 'initials' check (picture in ('logo', 'photo', 'initials')),
  -- Files in the public business-logos bucket (0016). No logo here means the business logo.
  logo_path text,
  photo_path text,
  work_path text,
  -- Set once they've subscribed and the free trial is over. The card is theirs from then on.
  earned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only the server writes cards, so nobody can mark their own card as earned.
alter table public.business_cards enable row level security;
drop policy if exists "owners read their card" on public.business_cards;
create policy "owners read their card" on public.business_cards for select using (public.is_owner(business_id));

commit;

notify pgrst, 'reload schema';
