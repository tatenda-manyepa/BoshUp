import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
import { CHECKED, jobSitesFor } from "@/lib/job-sites";
import { InboxTabs } from "../inbox/tabs";

export const metadata: Metadata = { title: "Find work" };

export default async function FindWorkPage() {
  const { business } = await requireOwner();
  const sites = jobSitesFor(business.trade);
  return (
    <>
      <PageHeader eyebrow="Inbox" title="Find work" subtitle="Got a gap in the diary? These sites have customers looking for someone like you." />
      <InboxTabs active="find-work" quotes />
      <ul className="grid gap-4 lg:grid-cols-2">
        {sites.map((s) => (
          <li key={s.id} className="card flex animate-rise flex-col">
            <h2 className="h2">{s.name}</h2>
            <p className="mt-2 text-sm">{s.how}</p>
            <p className="mb-4 mt-3 text-sm text-muted">
              <span className="font-semibold text-ink">What it costs: </span>
              {s.cost}
            </p>
            <a className="btn-secondary mt-auto self-start px-3 py-1.5 text-sm" href={s.url} target="_blank" rel="noopener noreferrer">
              Open {s.name}
              <span className="sr-only"> (new tab)</span> <span aria-hidden="true">↗</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-xs text-muted">
        BoshUp! isn&apos;t partnered with these sites and earns nothing if you join. Costs were checked in {CHECKED} and can change, so read each site&apos;s own prices before you sign up.
      </p>
    </>
  );
}
