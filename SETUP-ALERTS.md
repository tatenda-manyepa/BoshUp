# BoshUp! app alerts (owners in the app, customers on WhatsApp)

1. Supabase > SQL Editor: run supabase/migrations/0009_app_alerts.sql FIRST
   (and 0007 + 0008 if you haven't yet).
2. Make the alert keys once, on your own computer (never paste them in a chat):
     npx web-push generate-vapid-keys
   Netlify > Site configuration > Environment variables, add:
     NEXT_PUBLIC_VAPID_PUBLIC_KEY = the Public Key
     VAPID_PRIVATE_KEY            = the Private Key
     VAPID_SUBJECT                = mailto:hello@kai-teq.com
   Until these are set, the "Turn on alerts" card stays hidden and alerts
   fall back to the WhatsApp owner template.
3. Upload every file in this zip to the same path in GitHub. package.json and
   package-lock.json are included (new package: web-push). Netlify redeploys.

Test:
- Android (Chrome) or a computer: Settings > Business > Turn on alerts. A test alert arrives.
- iPhone: open boshup.kai-teq.com in Safari > Share > Add to Home Screen, open it from
  the Home Screen, then Settings > Business > Turn on alerts (iOS 16.4+).
- In Practise with Jo, book something as a customer: no alert (test chats don't alert).
  A real WhatsApp booking request sends "New booking request"; tapping it opens Today.
- Texting the business number from the owner's mobile now only reaches Jo if
  "Let me text my business WhatsApp number" is ticked in Settings > Business.
