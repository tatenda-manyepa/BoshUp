import { DateTime } from "luxon";
import { receivedPence } from "@/lib/payment-rules";

/** The UK tax year (6 April to 5 April) that a date falls in, by its starting year. */
export function taxYearOf(date: Date, timezone = "Europe/London"): number {
  const d = DateTime.fromJSDate(date, { zone: timezone });
  return d < DateTime.fromObject({ year: d.year, month: 4, day: 6 }, { zone: timezone }) ? d.year - 1 : d.year;
}

export function taxYearRange(startYear: number, timezone = "Europe/London") {
  const from = DateTime.fromObject({ year: startYear, month: 4, day: 6 }, { zone: timezone });
  return { from: from.toJSDate(), to: from.plus({ years: 1 }).toJSDate(), label: `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}` };
}

export type ExportJob = {
  starts_at: string;
  status: string;
  customers: { name: string | null } | null;
  services: { name: string; trade?: string | null; price_from_pence: number | null; typical_cost_pence?: number | null } | null;
  quoted_pence?: number | null;
  amount_due_pence?: number | null;
  paid_pence?: number | null;
  paid_at?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  deposit_status?: string | null;
  deposit_pence?: number | null;
  deposit_paid_at?: string | null;
};

const cell = (v: string | number | null | undefined) => {
  const s = v == null ? "" : String(v);
  // Quote everything; stop spreadsheet formulas sneaking in from names.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
const pounds = (p: number | null | undefined) => (p == null ? "" : (p / 100).toFixed(2));

/** A CSV of finished jobs for the accountant: what each was worth, what was received and how, and usual costs. */
export function jobsCsv(jobs: ExportJob[], timezone: string): string {
  const head = ["Date", "Customer", "Service", "Trade", "Status", "Charged (£)", "Received (£)", "Paid by", "Date paid", "Deposit (£)", "Usual costs (£)", "Still owed (£)"];
  const rows = jobs.map((j) => {
    const charged = j.amount_due_pence ?? j.quoted_pence ?? j.services?.price_from_pence ?? null;
    const received = receivedPence(j);
    const owed = j.payment_status === "requested" ? (j.amount_due_pence ?? 0) : 0;
    const method = j.payment_status === "paid" ? (j.payment_method ?? "card") : j.deposit_status === "paid" ? "card (deposit)" : "";
    const paidAt = j.paid_at ?? j.deposit_paid_at;
    return [
      DateTime.fromISO(j.starts_at, { zone: timezone }).toFormat("dd/MM/yyyy"),
      j.customers?.name ?? "",
      j.services?.name ?? "",
      j.services?.trade ?? "",
      j.status === "no_show" ? "No-show" : j.status === "completed" ? "Done" : j.status,
      pounds(charged),
      pounds(received || null),
      method,
      paidAt ? DateTime.fromISO(paidAt, { zone: timezone }).toFormat("dd/MM/yyyy") : "",
      j.deposit_status === "paid" ? pounds(j.deposit_pence ?? 0) : "",
      pounds(j.services?.typical_cost_pence ?? null),
      owed ? pounds(owed) : "",
    ];
  });
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
