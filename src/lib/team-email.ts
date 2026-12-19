import "server-only";
import { safetyConfig } from "@/lib/safety/config";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Email a team invite through Resend. Returns false (and the owner shares the link) when email isn't set up. */
export async function emailInvite(to: string, businessName: string, inviter: string, link: string): Promise<boolean> {
  const key = safetyConfig.resendKey();
  if (!key) return false;
  const html = `<div style="font-family:Inter,Arial,sans-serif;color:#0d213d;max-width:480px">
<p style="font-size:18px;font-weight:700">You're invited to join ${esc(businessName)} on BoshUp!</p>
<p>${esc(inviter)} has added you to their team. You'll see the jobs passed to you, get alerts on your phone, and can chat with customers.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#ffd43b;color:#0d213d;font-weight:700;padding:12px 20px;border-radius:999px;text-decoration:none">Join the team</a></p>
<p style="font-size:12px;color:#5b6b82">The link works for 14 days. If you weren't expecting this, you can ignore it.</p>
</div>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: safetyConfig.emailFrom(), to: [to], subject: `Join ${businessName} on BoshUp!`, html }),
    });
    if (!res.ok) console.error("Invite email failed", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("Invite email failed", err);
    return false;
  }
}
