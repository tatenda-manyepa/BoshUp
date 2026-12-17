import "server-only";

/** Trust and safety settings, read from Netlify's environment variables. */
export const safetyConfig = {
  /** Comma-separated emails of KAI-TEQ staff who can open /admin. Nobody can until it's set. */
  adminEmails: () => (process.env.BOSHUP_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
  /** Resend API key, for emailing KAI-TEQ about new reports. Reports are still saved (and shown in /admin) without it. */
  resendKey: () => process.env.RESEND_API_KEY || "",
  reportsEmailTo: () => process.env.REPORTS_EMAIL_TO || "hello@kai-teq.com",
  emailFrom: () => process.env.EMAIL_FROM || "BoshUp! <no-reply@boshup.kai-teq.com>",
};
