"use client";
import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { savePage } from "./actions";

/** Settings card for the business's public page: address, intro, on/off, and a copy button. */
export function PageCard({ base, slug, intro, enabled, live }: { base: string; slug: string; intro: string; enabled: boolean; live: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = `${base}/b/${slug}`;
  return (
    <section className="card mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="h2">Your booking page</h2>
          <p className="mt-1 text-sm text-muted">One simple page with your logo, services and prices, and a Book on WhatsApp button. Share the link in messages and on social media.</p>
          <p className="mt-1 text-sm text-muted"><strong className="text-ink">It isn&apos;t a website.</strong> It sits on BoshUp!&apos;s address, not your own. If you connect Stripe, we give them this link so they can see what you do.</p>
        </div>
        {enabled && (
          <div className="flex gap-2">
            <a className="btn-secondary px-3 py-1.5 text-sm" href={url} target="_blank" rel="noopener noreferrer">Open</a>
            <button
              type="button"
              className="btn-secondary px-3 py-1.5 text-sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(url).catch(() => undefined);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        )}
      </div>
      {enabled && !live && <p className="mt-3 rounded-xl bg-sun-50 px-3 py-2 text-xs text-amber-900">The Book on WhatsApp button appears once your WhatsApp number is connected.</p>}
      <ActionForm action={savePage} className="mt-4 grid gap-3">
        <label className="text-sm">
          Page address
          <span className="mt-1 flex items-center rounded-xl border border-line bg-white focus-within:border-sun-600 focus-within:ring-4 focus-within:ring-sun-500/25">
            <span className="whitespace-nowrap pl-3.5 text-sm text-muted">{base.replace(/^https?:\/\//, "")}/b/</span>
            <input name="slug" defaultValue={slug} className="w-full rounded-xl bg-transparent px-1 py-2.5 text-sm outline-none" required />
          </span>
        </label>
        <label className="text-sm">
          A line about you (optional)
          <textarea name="page_intro" rows={2} maxLength={400} defaultValue={intro} className="input mt-1" placeholder="e.g. Gas Safe registered plumber, 15 years' experience, covering Derby and nearby." />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="page_enabled" defaultChecked={enabled} className="h-4 w-4 accent-[var(--color-sun-600)]" />
          Show my booking page
        </label>
      </ActionForm>
    </section>
  );
}
