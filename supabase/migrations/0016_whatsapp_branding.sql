-- 0016: the business's look on WhatsApp.
-- Logo (shown as the WhatsApp profile photo, on the welcome card and on reminder
-- and update messages), and whether a customer's first message gets the welcome card.
-- Safe to run more than once.

alter table public.businesses
  add column if not exists logo_path text,
  add column if not exists logo_updated_at timestamptz,
  add column if not exists wa_welcome_card boolean not null default true;

-- What happened when we last set the logo as the WhatsApp profile photo.
alter table public.whatsapp_accounts
  add column if not exists profile_photo_status text;

-- Logos are public pictures (WhatsApp fetches them by link). Only the server
-- uploads them, so there are no write policies on purpose.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', true, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
