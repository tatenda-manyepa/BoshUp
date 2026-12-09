import type { ReactNode } from "react";

export function Logo({ className = "", tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const onDark = tone === "dark";
  return (
    <span className={`group inline-flex items-center gap-2.5 font-display font-extrabold tracking-[-0.03em] ${className}`}>
      <span
        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl text-[16px] leading-none transition duration-300 ease-[var(--ease-smooth)] group-hover:-rotate-6 ${onDark ? "bg-sun-500 text-ink" : "bg-brand-700 text-white"}`}
        aria-hidden="true"
      >
        B<span className={onDark ? "text-ink" : "text-sun-500"}>!</span>
      </span>
      <span className={`text-xl ${onDark ? "text-white" : "text-ink"}`} aria-label="BoshUp!">
        Bosh<span className={onDark ? "text-sun-500" : "text-sun-600"}>Up!</span>
      </span>
    </span>
  );
}

export function PageHeader({ title, subtitle, action, eyebrow }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex animate-rise flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** The navy banner at the top of Today, in the product site's style. */
export function Hero({ eyebrow, title, children }: { eyebrow: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative mb-6 animate-rise overflow-hidden rounded-[22px] bg-brand-700 px-6 py-7 text-white shadow-[0_30px_60px_-25px_rgba(6,15,31,0.45)] md:px-8 md:py-9">
      <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-sun-500/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-56 rounded-full bg-brand-500/60 blur-3xl" aria-hidden="true" />
      <div className="relative">
        <p className="eyebrow mb-3 text-sun-500">{eyebrow}</p>
        <h1 className="font-display text-3xl font-extrabold leading-[1.02] tracking-[-0.04em] md:text-[2.6rem]">{title}</h1>
        {children && <div className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/75">{children}</div>}
      </div>
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[22px] border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <p className="font-display font-bold text-ink">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

const statusStyles: Record<string, string> = {
  pending: "bg-sun-50 text-amber-900 ring-1 ring-sun-500/50",
  confirmed: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-gray-100 text-gray-500 line-through",
  completed: "bg-brand-50 text-brand-700",
  no_show: "bg-red-100 text-red-700",
  needs_owner: "bg-red-100 text-red-700",
  open: "bg-wa/15 text-emerald-800",
  closed: "bg-gray-100 text-gray-600",
};

const statusLabels: Record<string, string> = {
  pending: "Needs approval",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  completed: "Done",
  no_show: "No-show",
  needs_owner: "Needs you",
  open: "On it",
  closed: "Closed",
};

export function StatusChip({ status }: { status: string }) {
  return <span className={`chip ${statusStyles[status] ?? "bg-gray-100 text-gray-700"}`}>{statusLabels[status] ?? status}</span>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "success" | "warning" | "error"; children: ReactNode }) {
  const styles = {
    info: "border-brand-100 bg-brand-50 text-brand-700",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-red-200 bg-red-50 text-red-800",
  }[tone];
  return <div className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>{children}</div>;
}
