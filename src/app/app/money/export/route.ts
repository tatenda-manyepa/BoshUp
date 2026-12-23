import { requireOwner } from "@/lib/auth";
import { jobsCsv, taxYearOf, taxYearRange, type ExportJob } from "@/lib/advisors/export";

export const dynamic = "force-dynamic";

/** Penny's export for the accountant: one tax year of finished jobs as a CSV (opens in Excel or Google Sheets). */
export async function GET(request: Request) {
  const { supabase, business } = await requireOwner();
  const year = Number(new URL(request.url).searchParams.get("year")) || taxYearOf(new Date(), business.timezone);
  const { from, to, label } = taxYearRange(year, business.timezone);
  const { data, error } = await supabase
    .from("bookings")
    .select("starts_at, status, quoted_pence, amount_due_pence, paid_pence, paid_at, payment_status, payment_method, deposit_status, deposit_pence, deposit_paid_at, customers(name), services(name, trade, price_from_pence, typical_cost_pence)")
    .eq("business_id", business.id)
    .neq("source", "test")
    .in("status", ["completed", "no_show"])
    .gte("starts_at", from.toISOString())
    .lt("starts_at", to.toISOString())
    .order("starts_at")
    .limit(10000)
    .returns<ExportJob[]>();
  if (error) return new Response("Couldn't load your jobs. Try again.", { status: 500 });
  const name = `${business.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "jobs"}-${label}.csv`;
  return new Response("\uFEFF" + jobsCsv(data ?? [], business.timezone), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
