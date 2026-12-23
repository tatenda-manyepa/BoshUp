import type { Metadata } from "next";
import { Empty, PageHeader } from "@/components/ui";
import { requireBusiness } from "@/lib/auth";
import { fmtDay, initials } from "@/lib/format";
import { InboxTabs } from "../inbox/tabs";

export const metadata: Metadata = { title: "Customers" };

type Row = {
  id: string;
  name: string | null;
  phone: string | null;
  postcode: string | null;
  created_at: string;
  bookings: { starts_at: string; status: string }[];
};

export default async function CustomersPage({ searchParams }: PageProps<"/app/customers">) {
  const { supabase, business, isOwner } = await requireBusiness();
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  let query = supabase
    .from("customers")
    .select("id, name, phone, postcode, created_at, bookings(starts_at, status)")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false })
    .limit(200);
  if (search) {
    const safe = search.replace(/[%,()]/g, "");
    query = query.or(`name.ilike.%${safe}%,phone.ilike.%${safe}%,postcode.ilike.%${safe}%`);
  }
  const { data } = await query.returns<Row[]>();
  const customers = (data ?? []).filter((c) => c.name || c.phone);

  return (
    <>
      <PageHeader title="Inbox" subtitle="Everyone who has messaged or booked." />
      <InboxTabs active="customers" quotes={isOwner} />
      <form className="mb-4">
        <input name="q" defaultValue={search} className="input max-w-sm" placeholder="Search name, phone or postcode" />
      </form>
      {customers.length ? (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Phone</th>
                <th className="px-5 py-3">Postcode</th>
                <th className="px-5 py-3">Bookings</th>
                <th className="px-5 py-3">Last booking</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {customers.map((c) => {
                const live = c.bookings.filter((b) => b.status !== "cancelled");
                const last = live.map((b) => b.starts_at).sort().at(-1);
                return (
                  <tr key={c.id}>
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-3">
                        <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-700 font-display text-xs font-bold text-sun-500">{initials(c.name)}</span>
                        <span className="font-medium">{c.name ?? "Unknown"}</span>
                      </span>
                    </td>
                    <td className="px-5 py-3">{c.phone ?? "—"}</td>
                    <td className="px-5 py-3">{c.postcode ?? "—"}</td>
                    <td className="px-5 py-3">{live.length}</td>
                    <td className="px-5 py-3">{last ? fmtDay(last, business.timezone) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={search ? "No matches" : "No customers yet"}>Customers are added automatically when they message or book.</Empty>
      )}
    </>
  );
}
