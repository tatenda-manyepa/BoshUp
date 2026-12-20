"use client";
import { useState, useTransition } from "react";
import { resetCalendarLink } from "./calendar-actions";

type Urls = { https: string; webcal: string; google: string; outlook: string };

/** "Add to my phone calendar": a private link that keeps the person's jobs in their own calendar app. */
export function CalendarLink({ urls }: { urls: Urls }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="relative">
      <button className="btn-secondary px-3 py-1.5 text-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Add to my phone calendar
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-line bg-white p-4 text-sm shadow-xl">
          <p className="font-semibold">Your jobs in your own calendar</p>
          <p className="mt-1 text-xs text-muted">New and changed jobs show up by themselves, usually within the hour. Keep this link private.</p>
          <div className="mt-3 grid gap-2">
            <a className="btn-primary py-2 text-sm" href={urls.webcal}>iPhone, iPad or Mac</a>
            <a className="btn-secondary py-2 text-sm" href={urls.google} target="_blank" rel="noopener noreferrer">Google Calendar (Android)</a>
            <a className="btn-secondary py-2 text-sm" href={urls.outlook} target="_blank" rel="noopener noreferrer">Outlook</a>
            <button
              className="btn-secondary py-2 text-sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(urls.https).catch(() => undefined);
                setCopied(true);
              }}
            >
              {copied ? "Link copied" : "Copy link (Samsung and others)"}
            </button>
          </div>
          <button
            className="mt-3 text-xs text-muted hover:text-ink hover:underline"
            disabled={pending}
            onClick={() => {
              if (confirm("Make a new link? The old one stops working, so you'll need to add the calendar again.")) start(async () => void (await resetCalendarLink()));
            }}
          >
            {pending ? "Making a new link…" : "Shared it by mistake? Make a new link"}
          </button>
        </div>
      )}
    </div>
  );
}
