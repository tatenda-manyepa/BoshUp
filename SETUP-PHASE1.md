# BoshUp! Phase 1 foundations: setup

Do these in order. Keep every key in a password manager, never in chats or documents.

## 1. Finish the reminders (from the last release)

The reminder code is already in GitHub. Three steps are left:

1. Make up a long random secret (your password manager can generate one).
2. **Netlify > Site configuration > Environment variables**: add `CRON_SECRET` with that secret. Then **Deploys > Trigger deploy**.
3. **Supabase > Project Settings > Vault > Add new secret**: name `boshup_cron_secret`, same value.
4. **Supabase > SQL Editor**: if you haven't yet, paste all of `supabase/migrations/0004_reminders.sql` and click **Run** once.

Check: **Database > Cron Jobs** in Supabase lists `boshup-reminders`, running every 15 minutes.

## 2. Run the new migration BEFORE uploading the code

**Supabase > SQL Editor > New query**: paste all of `supabase/migrations/0005_phase1_foundations.sql` and click **Run** once. It should say "Success". It's safe to run again.

It adds billing and business-check columns, the automations (all on), the reminder template status, and a private storage bucket `message-media` for customers' photos and voice notes.

## 3. Upload the files

Upload everything in the zip to the same paths in the GitHub repo (`tatenda-manyepa/BoshUp`). New folders are created by the upload. Netlify redeploys by itself.

The app keeps working without steps 4 to 6: the plan picker says payments aren't switched on yet, limited companies type their number, and sign-up doesn't text a code.

## 4. Stripe billing (Starter £29, Pro £59, Growth £99)

1. **Stripe > Developers > API keys**: copy the secret key into Netlify as `STRIPE_SECRET_KEY`. Use the test key (`sk_test_…`) first, then swap for the live key.
2. **Stripe > Developers > Webhooks > Add endpoint**
   - URL: `https://boshup.kai-teq.com/api/stripe/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`
   - Copy its **Signing secret** into Netlify as `STRIPE_WEBHOOK_SECRET`.
3. **Stripe > Settings > Billing > Customer portal**: switch on cancelling, updating cards and invoices. Under **Subscriptions**, allow switching plans and add the three BoshUp! products (they appear after the first checkout). Click **Save**.
4. Trigger a deploy in Netlify.

You don't need to create products: the first time someone picks a plan, the app creates "BoshUp! Starter", "BoshUp! Pro" and "BoshUp! Growth" with flat monthly GBP prices. Promotion codes are allowed at checkout, so you can make one in Stripe for the founding 10.

Repeat steps 1 to 3 in live mode when you switch to live keys (the webhook signing secret is different).

## 5. Companies House lookup

1. Register at developer.company-information.service.gov.uk, create an application, and add a **REST** API key (live).
2. Netlify: `COMPANIES_HOUSE_API_KEY` = that key. Trigger a deploy.

## 6. Mobile code at sign-up

The code is sent by Supabase, using a Twilio account.

1. **Supabase > Authentication > Sign In / Providers > Phone**: switch it on, choose **Twilio** (or Twilio Verify) and paste the Twilio details there (not in Netlify).
2. Netlify: `MOBILE_CODE_AT_SIGNUP` = `on`. Trigger a deploy.

## 7. Check it's working

- [ ] The app shows four tabs (Today, Inbox, Diary, Money) and a gear for Settings. Customers are under Inbox, Try BoshUp! under Settings.
- [ ] Settings > Automations shows reminders, checklist, feedback and aftercare all on, with words for your trade.
- [ ] Sign up a new test account: the Checks step texts a code and finds a company on Companies House.
- [ ] Settings > Plan & billing: pick Starter with Stripe's test card 4242 4242 4242 4242. You come back on Starter, and Stripe shows the subscription.
- [ ] Trial end: in Supabase Table Editor, set a test business's `created_at` to 8 days ago and `plan` to `trial`. The app shows only the plan picker, and BoshUp! doesn't reply in WhatsApp.
- [ ] Your own account: its trial ends 7 days after sign-up. To keep using it, set its `plan` to `growth` in the Table Editor.

## 8. First real WhatsApp number (once Meta allows it)

1. Connect the number in **Settings > WhatsApp**. The app also asks Meta to approve the `booking_reminder` template on that account; Settings > WhatsApp shows when it's approved (usually minutes).
2. From another phone, message the number asking for a booking. The reply arrives within about 10 seconds.
3. Send a photo of a "job": it appears in the Inbox chat, and BoshUp! mentions what it sees.
4. Send a voice note: it plays in the Inbox, and BoshUp! asks you to type the key details.
5. Approve the booking on Today. The customer gets a confirmation.
6. Book one for tomorrow, then check the reminder arrives between 8am and 8pm the day before.

`WHATSAPP_REMINDER_TEMPLATE` is now optional: it defaults to `booking_reminder`.
