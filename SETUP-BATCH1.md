# BoshUp! batch 1 (includes the Jo release, so upload this one instead of BoshUp-jo.zip)

## 1. Supabase > SQL Editor, in this order, BEFORE uploading
1. supabase/migrations/0007_jo_and_service_where.sql  (skip if you already ran it)
2. supabase/migrations/0008_after_job_and_owner_whatsapp.sql

## 2. GitHub
Upload every file in this zip to the same path in the repo (replace existing files).
index.html is the product site at the repo root (GitHub Pages).

## 3. Netlify (optional extras, the app works without them)
- NEXT_PUBLIC_SUPPORT_WHATSAPP = your support WhatsApp number (e.g. +447700900123), shown on /help.
- WHATSAPP_FEEDBACK_TEMPLATE = name of an approved utility template with {{1}} customer first name
  and {{2}} business name, e.g. "Hi {{1}}, thanks for choosing {{2}}. How would you rate the job,
  from 1 to 5? Just reply here." Without it, follow-ups only go to customers who messaged in the
  last 24 hours (WhatsApp's rule).
- WHATSAPP_OWNER_TEMPLATE (already in the code) carries the pre-job checklist when the owner
  hasn't texted their business number in the last 24 hours.
No cron change: the existing 15-minute job now also sends checklists and follow-ups.

## 4. Test after deploy
- Settings > Business: rename the assistant; check the name changes in the Ask button and Inbox.
- Settings > Automations: checklist, feedback and aftercare now say Live; add your Google review link.
- From the OWNER's mobile (saved in Settings > Business), text the business WhatsApp number:
  "what's on this week?". Jo answers as your assistant. (Test customer chats from a different phone.)
- A customer replying STOP gets a confirmation and no more reminders; START turns them back on.
- Diary: days with postcodes show areas and driving time.
- /help page; product site pricing and Start free trial buttons.
