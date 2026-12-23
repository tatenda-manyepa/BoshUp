function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabasePublishableKey: () => required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  supabaseSecretKey: () => required("SUPABASE_SECRET_KEY"),
  appUrl: () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  anthropicKey: () => required("ANTHROPIC_API_KEY"),
  anthropicModel: () => process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
  /** The owner's assistant gives job guidance, so it gets the stronger model. */
  joModel: () => process.env.JO_MODEL || "claude-opus-5-5",
  metaAppId: () => required("NEXT_PUBLIC_META_APP_ID"),
  metaAppSecret: () => required("META_APP_SECRET"),
  whatsappVerifyToken: () => required("WHATSAPP_VERIFY_TOKEN"),
  graphVersion: () => process.env.WHATSAPP_GRAPH_VERSION || "v24.0",
  registerPin: () => process.env.WHATSAPP_REGISTER_PIN || "",
  ownerTemplate: () => process.env.WHATSAPP_OWNER_TEMPLATE || "",
  /** Shared secret the Supabase scheduled job sends to /api/cron/* routes. */
  cronSecret: () => process.env.CRON_SECRET || "",
  /** Optional: Google Calendar sync (a Google Cloud OAuth client, web application). */
  googleClientId: () => process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: () => process.env.GOOGLE_CLIENT_SECRET || "",
  /** Approved utility template for appointment reminders, with 4 body variables. */
  reminderTemplate: () => process.env.WHATSAPP_REMINDER_TEMPLATE || "",
  reminderTemplateLang: () => process.env.WHATSAPP_REMINDER_TEMPLATE_LANG || "en_GB",
  /** Optional approved utility template for after-job follow-ups, with {{1}} customer name and {{2}} business name. */
  feedbackTemplate: () => process.env.WHATSAPP_FEEDBACK_TEMPLATE || "",
  feedbackTemplateLang: () => process.env.WHATSAPP_FEEDBACK_TEMPLATE_LANG || "en_GB",
  /** Phone notifications (web push). Make a pair once with `npx web-push generate-vapid-keys`. Alerts are off until both are set. */
  vapidPublicKey: () => process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "",
  vapidPrivateKey: () => process.env.VAPID_PRIVATE_KEY || "",
  vapidSubject: () => process.env.VAPID_SUBJECT || "mailto:hello@kai-teq.com",
  /** The day BoshUp! goes on sale, e.g. 2027-02-01. Starts the 6-month free business card offer; until it's set, the offer is open. */
  launchDate: () => (process.env.LAUNCH_DATE || "").trim(),
  /** Optional: KAI-TEQ's support WhatsApp number for the Help page, e.g. +447700900123. */
  supportWhatsapp: () => process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "",
  ownerTemplateLang: () => process.env.WHATSAPP_OWNER_TEMPLATE_LANG || "en_GB",
  /** Stripe secret key (sk_live_… or sk_test_…). Billing is off until it's set. */
  stripeSecretKey: () => required("STRIPE_SECRET_KEY"),
  stripeConfigured: () => Boolean(process.env.STRIPE_SECRET_KEY),
  stripeWebhookSecret: () => required("STRIPE_WEBHOOK_SECRET"),
  /** Optional: a second Stripe webhook, for events on traders' own accounts (deposits paid). */
  stripeConnectWebhookSecret: () => process.env.STRIPE_CONNECT_WEBHOOK_SECRET || "",
  /** Free key from developer.company-information.service.gov.uk. Lookups are off until it's set. */
  companiesHouseKey: () => process.env.COMPANIES_HOUSE_API_KEY || "",
  /** "on" once Supabase's phone provider (Twilio) is set up: sign-up then asks for a code sent to the owner's mobile. */
  mobileCodeAtSignup: () => ["on", "true", "yes", "1"].includes((process.env.MOBILE_CODE_AT_SIGNUP ?? "").trim().replace(/^["']|["']$/g, "").toLowerCase()),
};
