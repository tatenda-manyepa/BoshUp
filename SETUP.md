# Setting up Onnie

Do these in order. Allow about an hour, plus Meta's review time. Keep every key and secret in a password manager. Never paste them into chats or documents.

## 1. GitHub

1. Create a **private** repository called `onnie` on GitHub.
2. Push this code to it (or upload the files through **Add file > Upload files**, keeping the folder structure).

## 2. Supabase (new project, separate from the internal KAI-TEQ app)

1. In Supabase, create a **new project** called `Onnie`, region **London (eu-west-2)**. Save the database password.
2. Open **SQL Editor**, paste all of `supabase/migrations/0001_onnie_init.sql`, and click **Run**. It should say "Success".
3. **Authentication > URL Configuration**
   - Site URL: your live address, e.g. `https://app.onnie.co.uk` (use the Vercel address until you have a domain)
   - Redirect URLs: add `https://YOUR-ADDRESS/auth/callback` and `http://localhost:3000/auth/callback`
4. **Authentication > Sign In / Providers > Email**: keep **Confirm email** on.
5. **Project Settings > API Keys**: copy
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - Publishable key → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - Secret key → `SUPABASE_SECRET_KEY` (server only)

## 3. Claude

1. In the Anthropic Console, create an API key just for Onnie and set a monthly spend limit.
2. `ANTHROPIC_API_KEY` = that key. `ANTHROPIC_MODEL` = `claude-haiku-5-5`.

## 4. Vercel

1. **Add New > Project**, import the `onnie` GitHub repository.
2. Add all the environment variables from `.env.example` (Production and Preview). Set `NEXT_PUBLIC_APP_URL` to the live address.
3. Deploy. Open the site, sign up with a test email, run the setup wizard, then open **Try Onnie** and book something. This works before WhatsApp is connected.

## 5. Meta (WhatsApp Cloud API)

You need a verified Meta Business account for KAI-TEQ.

1. **developers.facebook.com > My Apps > Create app**, type **Business**, link it to the KAI-TEQ business portfolio. Add the **WhatsApp** product.
2. **App settings > Basic**: copy the App ID → `NEXT_PUBLIC_META_APP_ID` and the App Secret → `META_APP_SECRET`.
3. **WhatsApp > Configuration > Webhook**
   - Callback URL: `https://YOUR-ADDRESS/api/whatsapp/webhook`
   - Verify token: make up a long random string, put it in `WHATSAPP_VERIFY_TOKEN` in Vercel and redeploy, then paste the same string here and click **Verify and save**
   - Under **Webhook fields**, subscribe to **messages**
4. **Quick test with Meta's test number:** go to **WhatsApp > API Setup**, add your own mobile as a test recipient, and create a permanent token (Business Settings > System users > Generate token with `whatsapp_business_messaging` and `whatsapp_business_management`). In Onnie, go to **Settings > WhatsApp > Connect with IDs instead**, paste the phone number ID, WhatsApp Business Account ID and token. Message the test number from your phone and Onnie should reply.
5. **Embedded Signup (so customers connect their own numbers):**
   - Add the **Facebook Login for Business** product. Under **Configurations**, create one for **WhatsApp Embedded Signup** with the `whatsapp_business_management` and `whatsapp_business_messaging` permissions. Copy its ID → `NEXT_PUBLIC_META_ES_CONFIG_ID`.
   - Add your live domain to **Allowed domains** and **Valid OAuth redirect URIs**.
   - Set `WHATSAPP_REGISTER_PIN` to a 6-digit PIN (used when registering new numbers).
   - Apply to become a **Tech Provider** (App Review → `whatsapp_business_management`, `whatsapp_business_messaging`, and Advanced Access). Until approved, only people with a role on your app can use Embedded Signup, which is fine for the founding 10.
6. **Optional owner alerts:** in WhatsApp Manager, create a **Utility** template named e.g. `onnie_owner_alert`, language English (UK), body: `Onnie: {{1}}`. Once approved, set `WHATSAPP_OWNER_TEMPLATE=onnie_owner_alert`. Owners then get a WhatsApp when a booking needs approval or a customer needs them. Without it, alerts only show in the app.

## 6. Check it's working

- [ ] Sign up, finish the wizard, and land on **Today**
- [ ] **Try Onnie**: ask for a booking. It offers real free times and the booking shows on **Today** as "Needs approval", marked Test
- [ ] Connect WhatsApp and message the number from another phone. The reply arrives within about 10 seconds
- [ ] Approve the booking. The customer gets a confirmation on WhatsApp
- [ ] In **Inbox**, write to the customer. Onnie pauses in that chat, and **Hand back to Onnie** resumes it
- [ ] Send "I can smell gas". Onnie gives the gas emergency number and the chat shows **Needs you**

## Good to know

- WhatsApp only allows free-form replies within 24 hours of the customer's last message. After that, the Inbox composer is disabled until they message again.
- Meta now charges for service replies beyond 1,000 a month per number, and for utility templates. Each business's own number gets its own 1,000.
- The webhook stores every delivery in `webhook_events` before processing. Failed ones have an `error` you can check in Supabase.
- Turning a business's Onnie off: **Settings > Business**, untick "Onnie replies to customers".
