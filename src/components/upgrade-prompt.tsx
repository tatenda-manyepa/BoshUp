import Link from "next/link";
import type { UpgradePrompt as Prompt } from "@/lib/upgrade-prompts";

/** A quiet nudge towards the next plan, next to the thing it would help with. */
export function UpgradePrompt({ prompt }: { prompt: Prompt | null }) {
  if (!prompt) return null;
  return (
    <aside className="mt-3 flex animate-rise flex-wrap items-center justify-between gap-3 rounded-2xl bg-sun-50 px-5 py-3.5 text-sm ring-1 ring-sun-500/40">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold text-ink">{prompt.title}</p>
        <p className="mt-0.5 text-muted">{prompt.text}</p>
      </div>
      <Link href="/app/settings/billing" className="btn-secondary px-3 py-1.5 text-xs">See {prompt.plan}</Link>
    </aside>
  );
}
