# Setting up BoshUp!

Do these in order. Allow about an hour, plus Meta's review time. Keep every key and secret in a password manager. Never paste them into chats or documents.


## 1. GitHub

The code lives in `tatenda-manyepa/BoshUp`. Never commit keys to it: they only go into Netlify and Supabase.

## 2. Supabase (separate from the internal KAI-TEQ app)

1. Create a **new project** called `BoshUp!`, region **London (eu-west-2)**. Save the database password.
2. Open **SQL Editor**, paste all of `supabase/migrations/0001_onnie_init.sql`, and click **Run** once. It should say "Success". Then open a new query, paste all of `supabase/migrations/0002_boshup_rebrand.sql`, and click **Run** once.
3. **Authentication > URL Configuration**
   - Site URL: `https://boshup.kai-teq.com` (use the `.netlify.app` address until the subdomain is live)
   - Redirect URLs: add `https://boshup.kai-teq.com/auth/callback`, `https://YOUR-SITE.netlify.app/auth/callback` and `http://localhost:3000/auth/callback`
4. **Authentication > Sign In / Providers > Email**: keep **Confirm email** on.
5. **Project Settings > API Keys**: these go into Netlify in step 4
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - Publishable key → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - Secret key → `SUPABASE_SECRET_KEY` (server only)

## 3. Claude

1. In the Anthropic Console, set a monthly spend limit under **Settings > Limits**, then create an API key named `boshup-prod`.
2. `ANTHROPIC_API_KEY` = that key. `ANTHROPIC_MODEL` = `claude-haiku-5-5`.

## 4. Netlify

1. **Add new project > Import an existing project > GitHub**, and pick `tatenda-manyepa/BoshUp`. If it isn't listed, choose **Configure the Netlify app on GitHub** and give it access to the repo.
2. Leave the build settings Netlify detects (Next.js). No `netlify.toml` is needed.
3. **Site configuration > Environment variables**, add:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable key |
   | `SUPABASE_SECRET_KEY` | Supabase Secret key |
   | `ANTHROPIC_API_KEY` | from step 3 |
   | `ANTHROPIC_MODEL` | `claude-haiku-5-5` |
   | `NEXT_PUBLIC_APP_URL` | `https://boshup.kai-teq.com` |

   The Meta and WhatsApp variables are added in step 5.
4. Deploy. Open the site, sign up with a test email, run the setup wizard, then open **Try BoshUp!** and book something. This works before WhatsApp is connected.
5. **Domain management > Add a domain**: enter `boshup.kai-teq.com`. If kai-teq.com uses Netlify DNS, Netlify adds the record for you. Otherwise add a CNAME record named `boshup` at the registrar, pointing at the site's `.netlify.app` address. Netlify then issues the HTTPS certificate.

After any change to environment variables, go to **Deploys > Trigger deploy** so the site picks them up.

## 5. Meta (WhatsApp Cloud API)

You need a verified Meta Business account for KAI-TEQ.

1. **developers.facebook.com > My Apps > Create app**, type **Business**, link it to the KAI-TEQ business portfolio. Add the **WhatsApp** product.
2. **App settings > Basic**: copy the App ID → `NEXT_PUBLIC_META_APP_ID` and the App Secret → `META_APP_SECRET` (both in Netlify).
3. **WhatsApp > Configuration > Webhook**
   - Callback URL: `https://boshup.kai-teq.com/api/whatsapp/webhook`
   - Verify token: make up a long random string, put it in `WHATSAPP_VERIFY_TOKEN` in Netlify and redeploy, then paste the same string here and click **Verify and save**
   - Under **Webhook fields**, subscribe to **messages**
4. **Quick test with Meta's test number:** go to **WhatsApp > API Setup**, add your own mobile as a test recipient, and create a permanent token (Business Settings > System users > Generate token with `whatsapp_business_messaging` and `whatsapp_business_management`). In the app, go to **Settings > WhatsApp > Connect with IDs instead**, paste the phone number ID, WhatsApp Business Account ID and token. Message the test number from your phone and the assistant should reply.
5. **Embedded Signup (so customers connect their own numbers):**
   - Add the **Facebook Login for Business** product. Under **Configurations**, create one for **WhatsApp Embedded Signup** with the `whatsapp_business_management` and `whatsapp_business_messaging` permissions. Copy its ID → `NEXT_PUBLIC_META_ES_CONFIG_ID`.
   - Add `boshup.kai-teq.com` to **Allowed domains** and **Valid OAuth redirect URIs**.
   - Set `WHATSAPP_REGISTER_PIN` to a 6-digit PIN (used when registering new numbers).
   - Apply to become a **Tech Provider** (App Review → `whatsapp_business_management`, `whatsapp_business_messaging`, and Advanced Access). Until approved, only people with a role on your app can use Embedded Signup, which is fine for the founding 10.
6. **Optional owner alerts:** in WhatsApp Manager, create a **Utility** template named e.g. `boshup_owner_alert`, language English (UK), body: `BoshUp!: {{1}}`. Once approved, set `WHATSAPP_OWNER_TEMPLATE=boshup_owner_alert`. Owners then get a WhatsApp when a booking needs approval or a customer needs them. Without it, alerts only show in the app.

Optional: `WHATSAPP_GRAPH_VERSION` (Graph API version) and `WHATSAPP_OWNER_TEMPLATE_LANG` (template language) have defaults in the code; only set them if you need to change them.

## 6. Check it's working

- [ ] Sign up, finish the wizard, and land on **Today**
- [ ] **Try BoshUp!**: ask for a booking. It offers real free times and the booking shows on **Today** as "Needs approval", marked Test
- [ ] Connect WhatsApp and message the number from another phone. The reply arrives within about 10 seconds
- [ ] Approve the booking. The customer gets a confirmation on WhatsApp
- [ ] In **Inbox**, write to the customer. The assistant pauses in that chat, and **Hand back** resumes it
- [ ] Send "I can smell gas". The assistant gives the gas emergency number and the chat shows **Needs you**

## Good to know

- WhatsApp only allows free-form replies within 24 hours of the customer's last message. After that, the Inbox composer is disabled until they message again.
- Meta now charges for service replies beyond 1,000 a month per number, and for utility templates. Each business's own number gets its own 1,000.
- The webhook stores every delivery in `webhook_events` before processing. Failed ones have an `error` you can check in Supabase.
- Turning a business's assistant off: **Settings > Business**, untick the "replies to customers" option.
