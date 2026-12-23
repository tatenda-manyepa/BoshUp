import type { Metadata } from "next";
import { Logo } from "@/components/ui";
import { isSuspended } from "@/lib/plans";
import { bookable, isExpired, lineTotal, pounds, qtyText, quoteName, validDay, type Quote } from "@/lib/quotes/rules";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Business } from "@/lib/types";
import { Respond } from "./respond";

export const metadata: Metadata = { title: "Your quote", robots: { index: false, follow: false } };

/** The page a customer opens to read and accept their quote. Shown only once the owner has approved it. */
export default async function QuotePage({ params }: PageProps<"/quote/[token]">) {
  const { token } = await params;
  const db = createAdminClient();
  const { data: q } = /^[A-Za-z0-9_-]{30,}$/.test(token) ? await db.from("quotes").select("*").eq("token", token).in("status", ["sent", "accepted", "declined"]).maybeSingle<Quote>() : { data: null };
  const [{ data: business }, { data: wa }, { data: customer }, { data: booked }] = q
    ? await Promise.all([
        db.from("businesses").select("*").eq("id", q.business_id).maybeSingle<Business>(),
        db.from("whatsapp_accounts").select("display_phone, status").eq("business_id", q.business_id).maybeSingle<{ display_phone: string | null; status: string }>(),
        q.customer_id ? db.from("customers").select("name").eq("id", q.customer_id).maybeSingle<{ name: string | null }>() : Promise.resolve({ data: null }),
        db.from("bookings").select("id").eq("quote_id", q.id).in("status", ["pending", "confirmed", "completed"]).limit(1).maybeSingle<{ id: string }>(),
      ])
    : [{ data: null }, { data: null }, { data: null }, { data: null }];

  if (!q || !business || isSuspended(business)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-8 md:py-12">
        <Logo />
        <div className="card mt-8 animate-rise p-6 md:p-7">
          <h1 className="h1 text-2xl">This quote isn&apos;t available</h1>
          <p className="mt-2 text-sm text-muted">It may have been changed or withdrawn. Get in touch with the business that sent it and ask for the latest one.</p>
        </div>
      </main>
    );
  }

  const digits = wa?.status === "connected" ? (wa.display_phone ?? "").replace(/\D/g, "") : "";
  const chat = (text: string) => (digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null);
  const expired = q.status === "sent" && isExpired(q);
  const owner = business.owner_name || business.name;
  const total = pounds(q.total_pence ?? 0);
  const name = quoteName(q).toLowerCase();
  const ask = chat(`Hi, I have a question about ${name}${q.title ? ` (${q.title})` : ""}: `);
  const pickTime = chat(`Hi, I've accepted ${name}${q.title ? ` (${q.title})` : ""}. When could you do it?`);

  return (
    <main className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <p className="font-display text-xl font-extrabold tracking-[-0.03em]">{business.name}</p>
      <div className="card mt-6 animate-rise p-6 md:p-7">
        <p className="eyebrow">{quoteName(q)}{q.sent_at ? ` · ${new Date(q.sent_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: business.timezone })}` : ""}</p>
        <h1 className="h1 mt-1 text-2xl">{q.title || "Your quote"}</h1>
        {customer?.name && <p className="mt-1 text-sm text-muted">For {customer.name}{q.postcode ? `, ${q.postcode}` : ""}</p>}

        <ul className="mt-5 divide-y divide-line border-y border-line text-sm">
          {q.lines.map((l, i) => (
            <li key={i} className="flex items-baseline justify-between gap-4 py-3">
              <span>
                {l.name}
                {qtyText(l) && <span className="block text-xs text-muted">{qtyText(l)}{l.qty !== 1 && l.unit_pence != null ? ` at ${pounds(l.unit_pence)} ${l.unit && l.unit !== "each" ? `per ${l.unit}` : "each"}` : ""}</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{pounds(lineTotal(l) ?? 0)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-baseline justify-between font-display text-2xl font-extrabold tracking-[-0.02em]">
          <span>Total</span>
          <span className="tabular-nums">{total}</span>
        </p>
        {business.vat_registered && <p className="text-right text-xs text-muted">Including VAT</p>}
        {q.note && <p className="mt-4 whitespace-pre-wrap rounded-xl bg-canvas px-4 py-3 text-sm">{q.note}</p>}

        {q.status === "accepted" ? (
          <div className="mt-6 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-800">
            <p className="font-semibold">You&apos;ve accepted this quote. Thank you!</p>
            <p className="mt-1">{booked ? "Your booking is in the diary." : bookable(q) && pickTime ? "Next, pick a time that suits you." : `${owner} will be in touch to arrange a date.`}</p>
            {!booked && bookable(q) && pickTime && <a className="btn-primary mt-3" href={pickTime}>Pick a time on WhatsApp</a>}
          </div>
        ) : q.status === "declined" ? (
          <p className="mt-6 rounded-xl bg-canvas px-4 py-3 text-sm">You&apos;ve turned this quote down. If you change your mind, get in touch with {owner}.</p>
        ) : expired ? (
          <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">This quote ran out on {validDay(q.valid_until!, business.timezone)}. Ask {owner} for a new one.</p>
        ) : (
          <>
            <Respond token={token} version={q.version} total={total} />
            <p className="mt-4 text-xs text-muted">
              Valid until {validDay(q.valid_until!, business.timezone)}. The price covers what&apos;s listed above. If anything needs to change, {owner} will agree it with you first.
            </p>
          </>
        )}
        {ask && q.status !== "accepted" && <a className="link mt-5 inline-block text-sm" href={ask}>Ask a question on WhatsApp</a>}
      </div>
      <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted">Sent with BoshUp! for {business.name}</p>
    </main>
  );
}
