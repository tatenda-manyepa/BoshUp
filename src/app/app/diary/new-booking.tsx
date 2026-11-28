"use client";
import { useActionState, useState } from "react";
import { createManualBooking, type ActionResult } from "../actions";

export function NewBooking({ services, defaultDate }: { services: { id: string; name: string }[]; defaultDate: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createManualBooking, null);
  if (!open) {
    return <button className="btn-primary" onClick={() => setOpen(true)}>+ Add booking</button>;
  }
  return (
    <form action={action} className="card mb-6 grid gap-3 sm:grid-cols-2">
      <h2 className="h2 sm:col-span-2">Add a booking yourself</h2>
      <label className="text-sm">Customer name<input name="customerName" className="input mt-1" required /></label>
      <label className="text-sm">Phone (optional)<input name="customerPhone" className="input mt-1" inputMode="tel" /></label>
      <label className="text-sm">
        Service
        <select name="serviceId" className="input mt-1" required>
          {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="text-sm">Postcode (optional)<input name="postcode" className="input mt-1 uppercase" /></label>
      <label className="text-sm">Date<input type="date" name="date" defaultValue={defaultDate} className="input mt-1" required /></label>
      <label className="text-sm">Start time<input type="time" name="time" defaultValue="09:00" className="input mt-1" required /></label>
      <label className="text-sm sm:col-span-2">Notes<input name="notes" className="input mt-1" /></label>
      {state && <p className={`text-sm sm:col-span-2 ${state.ok ? "text-emerald-700" : "text-red-700"}`}>{state.ok ? state.message : state.error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{pending ? "Adding…" : "Add booking"}</button>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Close</button>
      </div>
    </form>
  );
}
