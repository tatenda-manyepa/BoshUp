"use client";
import { useState, useTransition } from "react";
import { ActionForm } from "@/components/action-form";
import { priceText } from "@/lib/templates";
import type { Service } from "@/lib/types";
import { archiveService, saveService } from "../actions";

const pounds = (p: number | null) => (p == null ? "" : String(p / 100));

const WHERE_LABEL: Record<string, string> = { customer: "I go to them", business: "They come to me" };

function UpfrontFields({ s, allowed }: { s?: Service; allowed: boolean }) {
  const [mode, setMode] = useState<"none" | "deposit" | "full">(s?.pay_in_full ? "full" : (s?.deposit_pence ?? 0) > 0 ? "deposit" : "none");
  if (!allowed) return <input type="hidden" name="upfront" value="none" />;
  return (
    <>
      <label className="text-sm">
        Payment when booking
        <select name="upfront" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="input mt-1">
          <option value="none">Nothing upfront</option>
          <option value="deposit">A deposit</option>
          <option value="full">The full price</option>
        </select>
      </label>
      {mode === "deposit" ? (
        <label className="text-sm">Deposit (£)<input name="deposit" type="number" min={0.3} step="0.01" required defaultValue={s?.pay_in_full ? "" : pounds(s?.deposit_pence || null)} className="input mt-1" /></label>
      ) : (
        <p className="hint self-end pb-2 text-xs">{mode === "full" ? "Customers pay the price below when they book. Use a fixed price (no \"up to\")." : "You can still send a payment link after the job."}</p>
      )}
    </>
  );
}

function ServiceFields({ s, worksBothWays, trades, assistant, upfrontAllowed }: { s?: Service; worksBothWays: boolean; trades: string[]; assistant: string; upfrontAllowed: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="text-sm sm:col-span-2">Name<input name="name" defaultValue={s?.name} className="input mt-1" required /></label>
      <label className="text-sm">Length (minutes)<input name="duration_minutes" type="number" min={5} step={5} defaultValue={s?.duration_minutes ?? 60} className="input mt-1" /></label>
      <label className="text-sm">Price from (£)<input name="price_from" type="number" min={0} step="0.01" defaultValue={pounds(s?.price_from_pence ?? null)} className="input mt-1" /></label>
      <label className="text-sm">Price up to (£, optional)<input name="price_to" type="number" min={0} step="0.01" defaultValue={pounds(s?.price_to_pence ?? null)} className="input mt-1" /></label>
      <UpfrontFields s={s} allowed={upfrontAllowed} />
      <label className="text-sm sm:col-span-2">
        Usual costs per job (£, optional)
        <input name="typical_cost" type="number" min={0} step="0.01" defaultValue={pounds(s?.typical_cost_pence ?? null)} className="input mt-1" placeholder="Materials, parts, fuel" />
        <span className="hint mt-1 block text-xs">Only you and Penny see this. It lets her work out your profit per job.</span>
      </label>
      <label className="text-sm sm:col-span-2">Price note (optional)<input name="price_note" defaultValue={s?.price_note ?? ""} className="input mt-1" placeholder="e.g. plus parts, per hour" /></label>
      <label className="text-sm sm:col-span-2">Description (optional)<input name="description" defaultValue={s?.description ?? ""} className="input mt-1" /></label>
      <label className="text-sm sm:col-span-2">
        Questions {assistant} asks before booking (one per line)
        <textarea name="questions" rows={3} defaultValue={s?.questions.join("\n")} className="input mt-1" />
      </label>
      {trades.length > 1 ? (
        <label className="text-sm sm:col-span-2">
          Which trade
          <select name="trade" defaultValue={s?.trade ?? trades[0]} className="input mt-1">
            {[...new Set([...trades, ...(s?.trade ? [s.trade] : [])])].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="trade" value={s?.trade ?? trades[0] ?? ""} />
      )}
      {worksBothWays ? (
        <label className="text-sm sm:col-span-2">
          Where it happens
          <select name="location" defaultValue={s?.location ?? "any"} className="input mt-1">
            <option value="any">{assistant} asks the customer</option>
            <option value="customer">I go to them</option>
            <option value="business">They come to me</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="location" value={s?.location ?? "any"} />
      )}
    </div>
  );
}

export function ServiceEditor({ services, worksBothWays, trades, assistant = "Jo", upfrontAllowed = true }: { services: Service[]; worksBothWays: boolean; trades: string[]; assistant?: string; upfrontAllowed?: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {services.map((s) =>
        editing === s.id ? (
          <div key={s.id} className="card">
            <ActionForm action={saveService}>
              <ServiceFields s={s} worksBothWays={worksBothWays} trades={trades} assistant={assistant} upfrontAllowed={upfrontAllowed} />
            </ActionForm>
            <button className="mt-2 text-sm text-muted" onClick={() => setEditing(null)}>Close</button>
          </div>
        ) : (
          <div key={s.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{s.name}</p>
              <p className="text-sm text-muted">
                {s.duration_minutes} min · {priceText(s)}
                {s.deposit_pence > 0 ? (s.pay_in_full ? " · paid in full when booking" : ` · £${s.deposit_pence / 100} deposit`) : ""}
                {worksBothWays && s.location && WHERE_LABEL[s.location] ? ` · ${WHERE_LABEL[s.location]}` : ""}
                {trades.length > 1 && s.trade ? ` · ${s.trade}` : ""}
              </p>
              {s.questions.length > 0 && <p className="mt-1 text-xs text-muted">Asks: {s.questions.join(" · ")}</p>}
            </div>
            <div className="flex gap-2">
              <button className="btn-secondary px-3 py-1.5" onClick={() => setEditing(s.id)}>Edit</button>
              <button className="btn-danger px-3 py-1.5" disabled={pending} onClick={() => start(async () => void (await archiveService(s.id)))}>Remove</button>
            </div>
          </div>
        ),
      )}
      {editing === "new" ? (
        <div className="card">
          <h2 className="h2 mb-3">New service</h2>
          <ActionForm action={saveService} submitLabel="Add service">
            <ServiceFields worksBothWays={worksBothWays} trades={trades} assistant={assistant} upfrontAllowed={upfrontAllowed} />
          </ActionForm>
          <button className="mt-2 text-sm text-muted" onClick={() => setEditing(null)}>Close</button>
        </div>
      ) : (
        <button className="btn-primary" onClick={() => setEditing("new")}>+ Add a service</button>
      )}
    </div>
  );
}
