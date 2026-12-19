import "server-only";
import { safetyConfig } from "@/lib/safety/config";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Mail = { to: string; subject: string; heading: string; lines: string[]; button?: { label: string; url: string }; footer: string; replyTo?: string | null; fromName?: string };

/**
 * Send one email through Resend. Every email has a plain-text copy and a
 * reply-to a real person, which keeps it out of junk folders more often.
 * Returns false when email isn't set up or sending failed.
 */
export async function sendMail(m: Mail): Promise<boolean> {
  const key = safetyConfig.resendKey();
  if (!key) return false;
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f4f6fa">
<div style="font-family:Inter,Arial,sans-serif;color:#0d213d;max-width:480px;margin:0 auto;padding:28px 20px">
<p style="font-size:18px;font-weight:700;margin:0 0 12px">${esc(m.heading)}</p>
${m.lines.map((l) => `<p style="margin:0 0 12px;line-height:1.5">${esc(l)}</p>`).join("\n")}
${m.button ? `<p style="margin:20px 0"><a href="${esc(m.button.url)}" style="display:inline-block;background:#ffd43b;color:#0d213d;font-weight:700;padding:12px 20px;border-radius:999px;text-decoration:none">${esc(m.button.label)}</a></p>` : ""}
<p style="font-size:12px;color:#5b6b82;margin:16px 0 0">${esc(m.footer)}</p>
<p style="font-size:12px;color:#5b6b82;margin:8px 0 0">BoshUp! by KAI-TEQ Ltd</p>
</div></body></html>`;
  const text = [m.heading, "", ...m.lines, ...(m.button ? ["", `${m.button.label}: ${m.button.url}`] : []), "", m.footer, "", "BoshUp! by KAI-TEQ Ltd"].join("\n");
  const from = m.fromName ? safetyConfig.emailFrom().replace(/^[^<]*</, `${m.fromName.replace(/[<>"]/g, "")} via BoshUp! <`) : safetyConfig.emailFrom();
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html, text, ...(m.replyTo ? { reply_to: m.replyTo } : {}) }),
    });
    if (!res.ok) console.error("Email failed", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("Email failed", err);
    return false;
  }
}

/** Email a team invite. Returns false (and the owner shares the link) when email isn't set up. */
export function emailInvite(to: string, businessName: string, inviter: string, link: string, replyTo?: string | null): Promise<boolean> {
  return sendMail({
    to,
    replyTo,
    fromName: inviter,
    subject: `${inviter} invited you to join ${businessName} on BoshUp!`,
    heading: `You're invited to join ${businessName} on BoshUp!`,
    lines: [`${inviter} has added you to their team. You'll see the jobs passed to you, get alerts on your phone, and can chat with customers.`, "It's free for you. Joining takes about a minute."],
    button: { label: "Join the team", url: link },
    footer: "The link works for 14 days. If you weren't expecting this, you can ignore it.",
  });
}

/** The 6-digit code that proves an invited person owns the email. */
export function emailJoinCode(to: string, businessName: string, code: string): Promise<boolean> {
  return sendMail({
    to,
    subject: `${code} is your BoshUp! code`,
    heading: `Your code to join ${businessName}`,
    lines: [`Enter this code on the BoshUp! page to finish joining: ${code}`],
    footer: "The code works for 15 minutes. If you didn't ask for it, you can ignore this email.",
  });
}

/** A job passed to someone outside BoshUp!, with the yes/no link. */
export function emailJobOffer(to: string, a: { subName: string; from: string; businessName: string; job: string; when: string; link: string; note?: string | null; replyTo?: string | null }): Promise<boolean> {
  return sendMail({
    to,
    replyTo: a.replyTo,
    fromName: a.from,
    subject: `Can you take a job? ${a.job}, ${a.when}`,
    heading: `Hi ${a.subName}, can you take this job?`,
    lines: [`${a.from} from ${a.businessName} would like to pass you a job: ${a.job}, ${a.when}.`, ...(a.note ? [`Their note: ${a.note}`] : []), "Open the link to see the details and say yes or no. The customer's contact details show once you say yes."],
    button: { label: "See the job", url: a.link },
    footer: "You can reply to this email to reach them.",
  });
}

/** A job given to a team member who has no phone alerts set up. */
export function emailTeamJob(to: string, a: { name: string; businessName: string; job: string; when: string; link: string }): Promise<boolean> {
  return sendMail({
    to,
    fromName: a.businessName,
    subject: `New job: ${a.job}, ${a.when}`,
    heading: `Hi ${a.name}, you've got a new job`,
    lines: [`${a.businessName} has passed you a job: ${a.job}, ${a.when}.`, "Open BoshUp! to see the details. Tip: turn on alerts in the app so jobs reach your phone straight away."],
    button: { label: "Open my diary", url: a.link },
    footer: "You're getting this because you're on their team in BoshUp!.",
  });
}
