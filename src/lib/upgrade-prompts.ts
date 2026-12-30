import type { Plan } from "./types";

/**
 * A nudge towards the next plan, shown only at the moment it would help. One
 * at a time, and only for things that are built. The trial has everything, so
 * it gets none.
 */
export type UpgradePrompt = { plan: "Pro" | "Growth"; title: string; text: string };

/** This many jobs in one day is worth sharing out. */
export const BUSY_DAY_JOBS = 4;

/** Money: customers still owe them. */
export function moneyPrompt(plan: Plan, unpaidJobs: number): UpgradePrompt | null {
  if (plan !== "starter" || unpaidJobs < 1) return null;
  return { plan: "Pro", title: "Pro chases this for you", text: "If a customer hasn't paid after 3 days, they get a friendly reminder on WhatsApp, so you don't have to ask." };
}

/** Today: what's on their list right now. */
export function todayPrompt(plan: Plan, jobs: { status: string }[]): UpgradePrompt | null {
  const toDo = jobs.filter((j) => j.status === "confirmed").length;
  if (plan === "starter") {
    if (jobs.some((j) => j.status === "completed")) return { plan: "Pro", title: "Job done? Pro asks how it went", text: "Your customer gets a quick follow-up, and happy ones are asked for a Google review." };
    if (toDo) return { plan: "Pro", title: "Got everything for the job?", text: "Pro sends a checklist to your phone before each job, so nothing gets left behind." };
  }
  if (plan === "pro" && toDo >= BUSY_DAY_JOBS) return { plan: "Growth", title: "Busy day? Share it out", text: "Growth gives your team their own logins and diaries, so you can share the day out in a tap." };
  return null;
}
