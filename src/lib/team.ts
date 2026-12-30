import { randomBytes } from "node:crypto";
import { access, hasAnyPlan, isSuspended, type BillingFields } from "./plans";

export type Role = "owner" | "staff";

/** How long an invite link works for. */
export const INVITE_DAYS = 14;
/** Team members besides the owner. */
export const MAX_TEAM = 10;

/** Passing a job to another tradesperson, by link, comes with every plan (and the trial). */
export function canPassJobsOn(b: BillingFields, now = new Date()): boolean {
  return hasAnyPlan(b, now);
}

/**
 * A team (people with their own login and diary) comes with Growth, and with
 * the free trial so everyone can try it. People already on a team keep access
 * to their jobs whatever the plan; only inviting and assigning new jobs to
 * team members is gated.
 */
export function hasTeam(b: BillingFields, now = new Date()): boolean {
  if (isSuspended(b)) return false;
  const a = access(b, now);
  return a.state === "trial" || (a.state === "paid" && a.plan === "growth");
}

/** A long random token for invite and job links (URL safe). */
export function newToken(): string {
  return randomBytes(24).toString("base64url");
}

export function inviteExpired(createdAt: string, now = new Date()): boolean {
  return now.getTime() - Date.parse(createdAt) > INVITE_DAYS * 24 * 60 * 60 * 1000;
}

export type InviteState = "ok" | "expired" | "used" | "revoked";
export function inviteState(i: { created_at: string; accepted_at: string | null; revoked_at: string | null }, now = new Date()): InviteState {
  if (i.revoked_at) return "revoked";
  if (i.accepted_at) return "used";
  if (inviteExpired(i.created_at, now)) return "expired";
  return "ok";
}

/** UK mobile to the digits wa.me wants (447…), or null. */
export function waDigits(phone: string | null | undefined): string | null {
  const d = (phone ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return /^\+\d{8,15}$/.test(d) ? d.slice(1) : null;
  if (d.startsWith("07") && d.length === 11) return `44${d.slice(1)}`;
  if (d.startsWith("447") && d.length === 12) return d;
  return null;
}

/** Who's doing a job, for showing in the diary. */
export function doerLabel(
  b: { assigned_to: string | null; sub_name: string | null; handoff_status?: string | null },
  names: Record<string, string>,
): string | null {
  if (b.sub_name) {
    const s = b.handoff_status === "accepted" ? "accepted" : b.handoff_status === "declined" ? "declined" : "asked";
    return `${b.sub_name} (${s})`;
  }
  if (b.assigned_to) return names[b.assigned_to] ?? "Team member";
  return null;
}
