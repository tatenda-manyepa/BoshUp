import type { ReactNode } from "react";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${className}`}>
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-brand-600 text-[15px] font-extrabold leading-none tracking-tighter text-white" aria-hidden="true">
        B<span className="text-sun-500">!</span>
      </span>
      <span className="text-lg" aria-label="BoshUp!">Bosh<span className="text-sun-500">Up!</span></span>
    </span>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

const statusStyles: Record<string, string> = {
  pending: "bg-sun-400/30 text-amber-900",
  confirmed: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-gray-100 text-gray-500 line-through",
  completed: "bg-brand-100 text-brand-700",
  no_show: "bg-red-100 text-red-700",
  needs_owner: "bg-red-100 text-red-700",
  open: "bg-emerald-100 text-emerald-800",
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
