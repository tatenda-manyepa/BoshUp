import "server-only";
import { safetyConfig } from "./config";
import { reasonLabel, type ReportInput } from "./reports";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Email KAI-TEQ about a new report, through Resend. A failure is logged; the report is already saved. */
export async function emailNewReport(report: ReportInput & { id: string; matchedBusiness: string | null }, adminUrl: string) {
  const key = safetyConfig.resendKey();
  if (!key) return;
  const rows: [string, string | undefined | null][] = [
    ["What happened", reasonLabel(report.reason)],
    ["Business (matched)", report.matchedBusiness ?? "No match yet"],
    ["Business name given", report.business_name],
    ["WhatsApp number given", report.business_phone],
    ["Reporter", report.reporter_name],
    ["Reporter contact", report.reporter_contact],
  ];
  const html = `<p><strong>New report on BoshUp!</strong></p>
<table cellpadding="4">${rows.filter(([, v]) => v).map(([k, v]) => `<tr><td><strong>${esc(k)}</strong></td><td>${esc(String(v))}</td></tr>`).join("")}</table>
<p style="white-space:pre-wrap">${esc(report.details)}</p>
<p><a href="${esc(adminUrl)}">Open in BoshUp! admin</a> to switch off their WhatsApp or suspend the account.</p>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: safetyConfig.emailFrom(),
        to: [safetyConfig.reportsEmailTo()],
        subject: `Report: ${reasonLabel(report.reason)} · ${report.matchedBusiness ?? report.business_name ?? report.business_phone ?? "unknown business"}`,
        html,
        ...(report.reporter_contact?.includes("@") ? { reply_to: report.reporter_contact } : {}),
      }),
    });
    if (!res.ok) console.error("Report email failed", res.status, await res.text());
  } catch (err) {
    console.error("Report email failed", err);
  }
}
