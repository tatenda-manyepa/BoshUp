import "server-only";
import { stripe } from "@/lib/stripe";

/**
 * Read-only figures from a trader's own Stripe account, for the Money page:
 * balance, the next payout, and this month's card payments and fees.
 * BoshUp! only reads these; it never moves the trader's money.
 */

type Amount = { amount: number; currency: string };
type BalanceTxn = { id: string; amount: number; fee: number; net: number; currency: string; type: string; created: number; description: string | null; status: string };
type Payout = { id: string; amount: number; currency: string; arrival_date: number; status: string };

export type StripeFigures = {
  available: number;
  pending: number;
  nextPayout: { amount: number; arrives: string; status: string } | null;
  month: { gross: number; fees: number; refunds: number; payments: number };
  recent: { id: string; kind: "payment" | "refund" | "payout" | "other"; amount: number; fee: number; at: string; description: string | null }[];
};

const gbp = (list: Amount[] | undefined) => (list ?? []).filter((a) => a.currency === "gbp").reduce((s, a) => s + a.amount, 0);

export function kindOf(type: string): "payment" | "refund" | "payout" | "other" {
  if (type === "charge" || type === "payment") return "payment";
  if (type === "refund" || type === "payment_refund") return "refund";
  if (type === "payout") return "payout";
  return "other";
}

/** Sum a month's balance transactions (in pence). */
export function monthTotals(txns: Pick<BalanceTxn, "type" | "amount" | "fee" | "currency">[]) {
  const t = { gross: 0, fees: 0, refunds: 0, payments: 0 };
  for (const x of txns) {
    if (x.currency !== "gbp") continue;
    const k = kindOf(x.type);
    if (k === "payment") {
      t.gross += x.amount;
      t.fees += x.fee;
      t.payments++;
    } else if (k === "refund") t.refunds += -x.amount;
  }
  return t;
}

export async function stripeFigures(accountId: string, monthStart: Date): Promise<StripeFigures> {
  const as = accountId;
  const since = Math.floor(monthStart.getTime() / 1000);
  const [balance, payouts, month, recent] = await Promise.all([
    stripe<{ available: Amount[]; pending: Amount[] }>("GET", "balance", {}, undefined, as),
    stripe<{ data: Payout[] }>("GET", "payouts", { limit: 5 }, undefined, as),
    stripe<{ data: BalanceTxn[] }>("GET", "balance_transactions", { limit: 100, created: { gte: since } }, undefined, as),
    stripe<{ data: BalanceTxn[] }>("GET", "balance_transactions", { limit: 8 }, undefined, as),
  ]);
  const upcoming = payouts.data
    .filter((p) => p.currency === "gbp" && (p.status === "pending" || p.status === "in_transit"))
    .sort((a, b) => a.arrival_date - b.arrival_date)[0];
  return {
    available: gbp(balance.available),
    pending: gbp(balance.pending),
    nextPayout: upcoming ? { amount: upcoming.amount, arrives: new Date(upcoming.arrival_date * 1000).toISOString(), status: upcoming.status } : null,
    month: monthTotals(month.data),
    recent: recent.data.map((x) => ({ id: x.id, kind: kindOf(x.type), amount: x.amount, fee: x.fee, at: new Date(x.created * 1000).toISOString(), description: x.description })),
  };
}
