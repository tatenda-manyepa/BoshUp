-- BoshUp! 0018: every business gets its own public page, boshup.kai-teq.com/b/<slug>,
-- with its logo, services, prices and a "Book on WhatsApp" button. The same address
-- is handed to Stripe as the business website, so traders without one aren't asked.
-- Run this in Supabase (SQL editor) BEFORE uploading the code that uses it. Safe to run again.

begin;

alter table public.businesses add column if not exists slug text;
alter table public.businesses add column if not exists page_enabled boolean not null default true;
alter table public.businesses add column if not exists page_intro text;
alter table public.businesses drop constraint if exists businesses_slug_format;
alter table public.businesses add constraint businesses_slug_format check (slug is null or slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
create unique index if not exists businesses_slug_idx on public.businesses (slug) where slug is not null;

-- "Kinte Kunta's Plumbing" → "kinte-kuntas-plumbing", plus a short tail if it's taken.
create or replace function public.business_slug_base(n text) returns text
language sql immutable as $$
  select coalesce(nullif(trim(both '-' from left(regexp_replace(regexp_replace(lower(coalesce(n, '')), '''', '', 'g'), '[^a-z0-9]+', '-', 'g'), 50)), ''), 'business')
$$;

create or replace function public.set_business_slug() returns trigger
language plpgsql as $$
declare
  base text;
  candidate text;
begin
  if new.slug is not null then
    return new;
  end if;
  base := public.business_slug_base(new.name);
  candidate := base;
  if exists (select 1 from public.businesses where slug = candidate and id <> new.id) then
    candidate := base || '-' || left(replace(new.id::text, '-', ''), 4);
  end if;
  new.slug := candidate;
  return new;
end;
$$;

drop trigger if exists businesses_set_slug on public.businesses;
create trigger businesses_set_slug before insert or update on public.businesses
  for each row execute function public.set_business_slug();

-- Give existing businesses their address (the trigger fills it in).
update public.businesses set slug = null where slug is null;

commit;

notify pgrst, 'reload schema';
