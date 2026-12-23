"use client";
import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { approveBooking, declineBooking, resolveHandover, setBookingStatus, type ActionResult } from "./actions";
import { refundBookingDeposit } from "./deposit-actions";

function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      try {
        const r = await fn();
        setError(r.ok ? null : r.error);
      } catch (err) {
        unstable_rethrow(err);
        setError("That didn't go through. Check your signal and try again.");
      }
    });
  return { pending, error, run };
}

export function ApproveButtons({ id }: { id: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button className="btn-primary px-3 py-1.5" disabled={pending} onClick={() => run(() => approveBooking(id))}>Approve</button>
        <button className="btn-secondary px-3 py-1.5" disabled={pending} onClick={() => run(() => declineBooking(id))}>Decline</button>
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function DoneButtons({ id, noShowOnly = false }: { id: string; noShowOnly?: boolean }) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex gap-2">
      {!noShowOnly && <button className="btn-secondary px-3 py-1.5 text-xs" disabled={pending} onClick={() => run(() => setBookingStatus(id, "completed"))}>Done</button>}
      <button className="btn-secondary px-3 py-1.5 text-xs" disabled={pending} onClick={() => run(() => setBookingStatus(id, "no_show"))}>No-show</button>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function CancelButton({ id, assistant = "Jo", paid = false, passedTo = null }: { id: string; assistant?: string; paid?: boolean; passedTo?: string | null }) {
  const { pending, error, run } = useAction();
  const ask = [
    `Cancel this booking? ${assistant} will tell the customer on WhatsApp if we have their number.`,
    paid ? "They've paid: you can refund them under Show cancelled." : null,
    passedTo ? `Let ${passedTo} know too.` : null,
  ];
  return (
    <span className="flex flex-col items-end">
      <button
        className="text-xs font-medium text-red-700 hover:underline"
        disabled={pending}
        onClick={() => {
          if (confirm(ask.filter(Boolean).join("\n\n"))) run(() => setBookingStatus(id, "cancelled"));
        }}
      >
        {pending ? "Cancelling…" : "Cancel booking"}
      </button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}

export function ResolveButton({ id }: { id: string }) {
  const { pending, run } = useAction();
  return (
    <button className="btn-secondary px-3 py-1.5 text-xs" disabled={pending} onClick={() => run(() => resolveHandover(id))}>
      Mark sorted
    </button>
  );
}

export function RefundButton({ id, full = false }: { id: string; full?: boolean }) {
  const { pending, error, run } = useAction();
  return (
    <span className="flex flex-col items-end">
      <button
        className="text-xs font-medium text-muted hover:text-ink hover:underline"
        disabled={pending}
        onClick={() => {
          if (confirm(`Refund the ${full ? "payment" : "deposit"} to the customer? It comes out of your Stripe balance.`)) run(() => refundBookingDeposit(id));
        }}
      >
        {full ? "Refund payment" : "Refund deposit"}
      </button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
