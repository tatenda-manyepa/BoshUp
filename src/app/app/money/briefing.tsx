import type { Advisor, Figures } from "@/lib/advisors/insights";

const pounds = (pence: number) => `£${Math.round(pence / 100).toLocaleString("en-GB")}`;

/** The advisor's one picture: Penny's money on its way in, or Frank's next fortnight. */
export function BriefingPicture({ advisor, figures }: { advisor: Advisor; figures: Pick<Figures, "cashFlow" | "days" | "bookedPct"> }) {
  return advisor === "penny" ? <MoneyComing cashFlow={figures.cashFlow} /> : <Fortnight days={figures.days} />;
}

function MoneyComing({ cashFlow }: { cashFlow: Figures["cashFlow"] }) {
  const bars = [
    { label: "Owed now", pence: cashFlow.owedPence, note: "asked for, not paid yet", owed: true },
    ...cashFlow.weeks.map((w, i) => ({ label: i === 0 ? "This week" : w.label.replace("w/c ", ""), pence: w.pence, note: `${w.jobs} job${w.jobs === 1 ? "" : "s"} booked`, owed: false })),
  ];
  const most = Math.max(...bars.map((b) => b.pence));
  return (
    <figure>
      <figcaption className="text-sm font-semibold text-ink">Money on its way</figcaption>
      <ul className="mt-3 grid grid-cols-5 gap-2">
        {bars.map((b, i) => (
          <li key={b.label} title={`${b.label}: ${pounds(b.pence)}, ${b.note}`} className="group flex flex-col items-center text-center">
            <span className="flex h-24 w-full flex-col items-center justify-end border-b border-line">
              <span className={`mb-1 font-display text-sm font-bold ${b.pence ? "text-ink" : "text-muted"}`}>{pounds(b.pence)}</span>
              {b.pence > 0 && (
                <span
                  className={`w-8 origin-bottom animate-grow rounded-t transition-opacity duration-300 group-hover:opacity-80 ${b.owed ? "bg-sun-500" : "bg-brand-700"}`}
                  style={{ height: `${Math.max(6, Math.round((b.pence / most) * 68))}px`, animationDelay: `${i * 70}ms` }}
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="mt-1.5 text-[11px] leading-tight text-muted">{b.label}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

const STATES = { booked: "bg-brand-700 text-white", quiet: "border-2 border-dashed border-sun-600 bg-sun-50 text-ink", off: "bg-canvas text-muted" };
const words = (d: Figures["days"][number]) => (d.state === "booked" ? `${d.jobs} job${d.jobs === 1 ? "" : "s"}` : d.state === "quiet" ? "free" : "off");

function Fortnight({ days }: { days: Figures["days"] }) {
  return (
    <figure>
      <figcaption className="text-sm font-semibold text-ink">Your next 14 days</figcaption>
      <ul className="mt-3 grid grid-cols-7 gap-1.5">
        {days.map((d, i) => (
          <li
            key={d.label}
            title={`${d.label}: ${words(d)}`}
            className={`flex h-16 animate-pop flex-col items-center justify-center rounded-lg text-center leading-tight ${STATES[d.state]}`}
            style={{ animationDelay: `${i * 35}ms` }}
          >
            <span className="text-[11px]">{d.label.split(" ")[0]}</span>
            <span className="font-display text-sm font-bold">{d.label.split(" ")[1]}</span>
            <span className="text-[11px]">{words(d)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
