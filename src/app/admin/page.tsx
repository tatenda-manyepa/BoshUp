import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { Logo, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireAdmin } from "@/lib/safety/admin";
import { reasonLabel } from "@/lib/safety/reports";
import { access, planName } from "@/lib/plans";
import type { Business } from "@/lib/types";
import { flipSwitch, reviewFlag, updateReport } from "./actions";

export const metadata: Metadata = { title: "Admin · Trust and safety", robots: { index: false } };
export const dynamic = "force-dynamic";

type Report = {
  id: string;
  business_id: string | null;
  business_name: string | null;
  business_phone: string | null;
  reason: string;
  details: string;
  reporter_name: string | null;
  reporter_contact: string | null;
  status: "new" | "reviewing" | "actioned" | "closed";
  admin_notes: string | null;
  created_at: string;
};
type Flag = {
  id: string;
  business_id: string;
  conversation_id: string | null;
  source: "owner" | "fact_check";
  message_body: string | null;
  note: string | null;
  status: "new" | "fixed" | "dismissed";
  created_at: string;
};
type Account = { business_id: string; display_phone: string | null; verified_name: string | null; status: string };
type Row = Business & { account?: Account };

const when = (iso: string | null | undefined) => (iso ? DateTime.fromISO(iso).setZone("Europe/London").toFormat("d LLL yyyy, HH:mm") : "");

const BUSINESS_COLUMNS =
  "id, name, trade, business_type, owner_name, owner_mobile, owner_mobile_verified_at, home_postcode, legal_type, company_number, company_name, company_status, plan, created_at, subscription_status, whatsapp_off_at, whatsapp_off_reason, suspended_at, suspended_reason";

/** KAI-TEQ staff only: reports from the public, and the switches to stop a business. */
export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const { db, email } = await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const focus = typeof params.report === "string" ? params.report : "";

  const { data: reportRows } = await db
    .from("business_reports")
    .select("id, business_id, business_name, business_phone, reason, details, reporter_name, reporter_contact, status, admin_notes, created_at")
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<Report[]>();
  const reports = reportRows ?? [];

  const { data: flagRows } = await db
    .from("ai_flags")
    .select("id, business_id, conversation_id, source, message_body, note, status, created_at")
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<Flag[]>();
  const flags = flagRows ?? [];
  const flagBusinessIds = [...new Set(flags.map((f) => f.business_id))];
  const { data: flagBusinesses } = flagBusinessIds.length
    ? await db.from("businesses").select("id, name").in("id", flagBusinessIds).returns<{ id: string; name: string }[]>()
    : { data: [] as { id: string; name: string }[] };
  const flagNames = new Map((flagBusinesses ?? []).map((b) => [b.id, b.name]));
  const newFlags = flags.filter((f) => f.status === "new");
  const open = reports.filter((r) => r.status === "new" || r.status === "reviewing");

  // Businesses: a search, or everyone who's been reported or switched off, plus the newest sign-ups.
  let businesses: Business[] = [];
  if (q) {
    const digits = q.replace(/\D/g, "");
    const byPhone = digits.length >= 4 ? (await db.from("whatsapp_accounts").select("business_id").ilike("display_phone", `%${digits.slice(-8)}%`)).data ?? [] : [];
    const byOwner = digits.length >= 4 ? (await db.from("businesses").select("id").ilike("owner_mobile", `%${digits.slice(-8)}%`)).data ?? [] : [];
    const ids = [...byPhone.map((a) => a.business_id), ...byOwner.map((b) => b.id)];
    const safe = q.replace(/[%_,()]/g, "");
    let query = db.from("businesses").select(BUSINESS_COLUMNS).limit(50);
    query = ids.length ? query.or(`name.ilike.%${safe}%,id.in.(${ids.join(",")})`) : /^[0-9a-f-]{36}$/i.test(q) ? query.eq("id", q) : query.ilike("name", `%${safe}%`);
    businesses = ((await query).data ?? []) as Business[];
  } else {
    const flaggedIds = [...new Set(reports.map((r) => r.business_id).filter(Boolean))] as string[];
    const [{ data: flagged }, { data: off }, { data: recent }] = await Promise.all([
      flaggedIds.length ? db.from("businesses").select(BUSINESS_COLUMNS).in("id", flaggedIds) : Promise.resolve({ data: [] }),
      db.from("businesses").select(BUSINESS_COLUMNS).or("whatsapp_off_at.not.is.null,suspended_at.not.is.null").limit(100),
      db.from("businesses").select(BUSINESS_COLUMNS).order("created_at", { ascending: false }).limit(20),
    ]);
    const seen = new Map<string, Business>();
    for (const b of [...((off ?? []) as Business[]), ...((flagged ?? []) as Business[]), ...((recent ?? []) as Business[])]) seen.set(b.id, b);
    businesses = [...seen.values()];
  }
  const ids = businesses.map((b) => b.id);
  const { data: accounts } = ids.length
    ? await db.from("whatsapp_accounts").select("business_id, display_phone, verified_name, status").in("business_id", ids).returns<Account[]>()
    : { data: [] as Account[] };
  const rows: Row[] = businesses.map((b) => ({ ...b, account: accounts?.find((a) => a.business_id === b.id) }));
  const names = new Map(rows.map((b) => [b.id, b.name]));
  const reportCount = (id: string) => reports.filter((r) => r.business_id === id).length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 md:py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link href="/app"><Logo /></Link>
        <span className="text-sm text-muted">Signed in as {email}</span>
      </div>
      <p className="eyebrow mb-2">KAI-TEQ only</p>
      <h1 className="h1">Trust and safety</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-muted">
        <strong>Switch off WhatsApp</strong> stops BoshUp! answering or sending on the business&apos;s number at once; the owner can still log in. <strong>Suspend</strong> also locks the app. Both are logged and can be undone.
      </p>

      <section className="mt-8">
        <h2 className="h2 mb-1">AI answers to check {newFlags.length > 0 && <span className="chip ml-2 bg-red-100 text-red-700">{newFlags.length} new</span>}</h2>
        <p className="mb-3 max-w-2xl text-sm text-muted">
          Replies an owner marked <strong>Wrong answer</strong>, and replies the fact check stopped before they reached a customer. Use them to improve the assistant&apos;s instructions and the tricky-chat tests, then mark them fixed.
        </p>
        {flags.length === 0 ? (
          <Notice>Nothing flagged yet.</Notice>
        ) : (
          <div className="space-y-3">
            {flags.map((f) => (
              <details key={f.id} open={f.status === "new"} className="card p-5">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                  <FlagStatus status={f.status} />
                  <span className="font-semibold text-ink">{f.source === "owner" ? "Owner flagged" : "Fact check"}</span>
                  <span className="text-sm text-muted">{flagNames.get(f.business_id) ?? "Business"} · {when(f.created_at)}</span>
                </summary>
                <div className="mt-4 grid gap-5 md:grid-cols-[1.4fr_1fr]">
                  <div className="space-y-2 text-sm">
                    {f.message_body && <p className="whitespace-pre-wrap rounded-xl bg-brand-50 p-3 text-ink">{f.message_body}</p>}
                    {f.note && <p><span className="text-muted">{f.source === "owner" ? "Owner said:" : "Found:"}</span> {f.note}</p>}
                    <p className="font-mono text-xs text-muted/80">Business {f.business_id}{f.conversation_id ? ` · chat ${f.conversation_id}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    {f.status !== "fixed" && <FlagAction id={f.id} status="fixed" label="Fixed" />}
                    {f.status !== "dismissed" && <FlagAction id={f.id} status="dismissed" label="Not a problem" />}
                    {f.status !== "new" && <FlagAction id={f.id} status="new" label="Reopen" />}
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="h2 mb-3">Reports {open.length > 0 && <span className="chip ml-2 bg-red-100 text-red-700">{open.length} open</span>}</h2>
        {reports.length === 0 ? (
          <Notice>No reports yet. The public form is at /report.</Notice>
        ) : (
          <div className="space-y-3">
            {reports.map((r) => (
              <details key={r.id} open={r.id === focus || r.status === "new"} className={`card p-5 ${r.id === focus ? "ring-2 ring-sun-500/60" : ""}`}>
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                  <ReportStatus status={r.status} />
                  <span className="font-semibold text-ink">{reasonLabel(r.reason)}</span>
                  <span className="text-sm text-muted">
                    {r.business_id ? names.get(r.business_id) ?? "Matched business" : r.business_name || r.business_phone || "Unknown business"} · {when(r.created_at)}
                  </span>
                </summary>
                <div className="mt-4 grid gap-5 md:grid-cols-[1.4fr_1fr]">
                  <div className="space-y-2 text-sm">
                    <p className="whitespace-pre-wrap rounded-xl bg-brand-50 p-3 text-ink">{r.details}</p>
                    {r.business_name && <p><span className="text-muted">Name given:</span> {r.business_name}</p>}
                    {r.business_phone && <p><span className="text-muted">Number given:</span> {r.business_phone}</p>}
                    <p>
                      <span className="text-muted">Reporter:</span> {r.reporter_name || "Not given"}
                      {r.reporter_contact && <> · {r.reporter_contact.includes("@") ? <a className="link" href={`mailto:${r.reporter_contact}`}>{r.reporter_contact}</a> : r.reporter_contact}</>}
                    </p>
                    {r.business_id && (
                      <div className="flex flex-wrap gap-2 pt-2">
                        <SwitchButton businessId={r.business_id} reportId={r.id} action="whatsapp_off" label="Switch off their WhatsApp" reason={`Report ${r.id.slice(0, 8)}: ${reasonLabel(r.reason)}`} danger />
                        <SwitchButton businessId={r.business_id} reportId={r.id} action="suspend" label="Suspend account" reason={`Report ${r.id.slice(0, 8)}: ${reasonLabel(r.reason)}`} danger />
                      </div>
                    )}
                  </div>
                  <form action={updateReport} className="space-y-3">
                    <input type="hidden" name="report_id" value={r.id} />
                    <div>
                      <label className="label" htmlFor={`status-${r.id}`}>Status</label>
                      <select className="input" id={`status-${r.id}`} name="status" defaultValue={r.status}>
                        <option value="new">New</option>
                        <option value="reviewing">Looking into it</option>
                        <option value="actioned">Action taken</option>
                        <option value="closed">Closed, no action</option>
                      </select>
                    </div>
                    <div>
                      <label className="label" htmlFor={`biz-${r.id}`}>Business id</label>
                      <input className="input font-mono text-xs" id={`biz-${r.id}`} name="business_id" defaultValue={r.business_id ?? ""} placeholder="Paste from the list below to link it" />
                    </div>
                    <div>
                      <label className="label" htmlFor={`notes-${r.id}`}>Notes</label>
                      <textarea className="input min-h-20" id={`notes-${r.id}`} name="admin_notes" defaultValue={r.admin_notes ?? ""} />
                    </div>
                    <SubmitButton pendingText="Saving…" className="btn-secondary">Save</SubmitButton>
                  </form>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 className="h2">Businesses</h2>
          <form className="flex gap-2" action="/admin">
            <input className="input w-64" name="q" defaultValue={q} placeholder="Name, WhatsApp number or id" aria-label="Find a business" />
            <button className="btn-secondary">Find</button>
          </form>
        </div>
        {!q && <p className="mb-3 text-sm text-muted">Showing businesses that are switched off, suspended or reported, then the 20 newest.</p>}
        <div className="space-y-3">
          {rows.length === 0 && <Notice>No businesses found.</Notice>}
          {rows.map((b) => {
            const a = access(b);
            const off = Boolean(b.whatsapp_off_at);
            const suspended = Boolean(b.suspended_at);
            return (
              <div key={b.id} className={`card flex flex-wrap items-start justify-between gap-4 p-5 ${suspended ? "border-red-300" : off ? "border-amber-300" : ""}`}>
                <div className="min-w-0 space-y-1 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-bold text-ink">{b.name}</span>
                    {suspended ? <span className="chip bg-red-100 text-red-700">Suspended</span> : off ? <span className="chip bg-amber-100 text-amber-900">WhatsApp off</span> : <span className="chip bg-emerald-100 text-emerald-800">Live</span>}
                    {reportCount(b.id) > 0 && <span className="chip bg-red-50 text-red-700">{reportCount(b.id)} report{reportCount(b.id) === 1 ? "" : "s"}</span>}
                  </p>
                  <p className="text-muted">
                    {b.trade || b.business_type} · {b.owner_name || "No owner name"} · {b.owner_mobile || "no mobile"}
                    {b.owner_mobile_verified_at ? " (code checked)" : ""} · {b.home_postcode || "no postcode"}
                  </p>
                  <p className="text-muted">
                    WhatsApp: {b.account?.display_phone ?? "not connected"}
                    {b.account?.verified_name ? ` (${b.account.verified_name})` : ""} · {planName(b.plan)}
                    {a.state === "ended" ? " (ended)" : ""} · joined {when(b.created_at)}
                  </p>
                  {b.legal_type === "limited" && (
                    <p className="text-muted">Companies House: {b.company_name ?? "?"} ({b.company_number ?? "?"}), {b.company_status ?? "unchecked"}</p>
                  )}
                  {(suspended || off) && (
                    <p className="text-red-700">
                      {suspended ? `Suspended ${when(b.suspended_at)}` : `WhatsApp off since ${when(b.whatsapp_off_at)}`}
                      {(b.suspended_reason || b.whatsapp_off_reason) && `: ${b.suspended_reason || b.whatsapp_off_reason}`}
                    </p>
                  )}
                  <p className="font-mono text-xs text-muted/80">{b.id}</p>
                </div>
                <div className="flex flex-col items-stretch gap-2">
                  {!off && !suspended && <SwitchButton businessId={b.id} action="whatsapp_off" label="Switch off WhatsApp" danger askReason />}
                  {off && !suspended && <SwitchButton businessId={b.id} action="whatsapp_on" label="Switch WhatsApp back on" />}
                  {!suspended && <SwitchButton businessId={b.id} action="suspend" label="Suspend account" danger askReason />}
                  {suspended && <SwitchButton businessId={b.id} action="reinstate" label="Reinstate account" />}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}

function ReportStatus({ status }: { status: Report["status"] }) {
  const s = {
    new: ["New", "bg-red-100 text-red-700"],
    reviewing: ["Looking into it", "bg-sun-50 text-amber-900 ring-1 ring-sun-500/50"],
    actioned: ["Action taken", "bg-brand-50 text-brand-700"],
    closed: ["Closed", "bg-gray-100 text-gray-600"],
  }[status];
  return <span className={`chip ${s[1]}`}>{s[0]}</span>;
}

function FlagStatus({ status }: { status: Flag["status"] }) {
  const s = {
    new: ["New", "bg-red-100 text-red-700"],
    fixed: ["Fixed", "bg-emerald-100 text-emerald-800"],
    dismissed: ["Not a problem", "bg-gray-100 text-gray-600"],
  }[status];
  return <span className={`chip ${s[1]}`}>{s[0]}</span>;
}

function FlagAction({ id, status, label }: { id: string; status: Flag["status"]; label: string }) {
  return (
    <form action={reviewFlag}>
      <input type="hidden" name="flag_id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton pendingText="Saving…" className="btn-secondary">{label}</SubmitButton>
    </form>
  );
}

function SwitchButton(props: { businessId: string; action: "whatsapp_off" | "whatsapp_on" | "suspend" | "reinstate"; label: string; reportId?: string; reason?: string; danger?: boolean; askReason?: boolean }) {
  return (
    <form action={flipSwitch} className="flex gap-2">
      <input type="hidden" name="business_id" value={props.businessId} />
      <input type="hidden" name="action" value={props.action} />
      {props.reportId && <input type="hidden" name="report_id" value={props.reportId} />}
      {props.askReason ? (
        <input className="input w-44 py-2 text-xs" name="reason" placeholder="Reason (kept on record)" aria-label="Reason" />
      ) : (
        props.reason && <input type="hidden" name="reason" value={props.reason} />
      )}
      <SubmitButton pendingText="One moment…" className={props.danger ? "btn-danger whitespace-nowrap" : "btn-secondary whitespace-nowrap"}>
        {props.label}
      </SubmitButton>
    </form>
  );
}
