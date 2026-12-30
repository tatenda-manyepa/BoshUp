/**
 * Places to find or bid for work, shown under Inbox › Find work on every plan.
 * BoshUp! isn't partnered with any of them. Each "cost" is what the site's own
 * pages said when CHECKED was set, so re-read those pages before changing it.
 * Rated People is left out on purpose: it closed its memberships and sends
 * trades to Checkatrade.
 */
import { findTrade } from "./trades";

export type JobSite = {
  id: string;
  name: string;
  url: string;
  /** How you win work there. */
  how: string;
  /** When it costs money. */
  cost: string;
  /** Trade groups it suits (see trades.ts). Leave out when it suits everyone. */
  groups?: string[];
};

export const CHECKED = "December 2026";

const HOME = ["Trades", "Home & garden"];

export const JOB_SITES: JobSite[] = [
  {
    id: "bark",
    name: "Bark",
    url: "https://www.bark.com/en/gb/sellers/pricing/",
    how: "See local requests and contact the ones you want. Up to 5 businesses can reply to each, so being early counts.",
    cost: "Free to join. You spend credits on each customer you contact, whether or not you win the job.",
  },
  {
    id: "mybuilder",
    name: "MyBuilder",
    url: "https://www.mybuilder.com/register-as-tradesman",
    how: "Send a short introduction to jobs you like. The customer picks who to shortlist.",
    cost: "Free to join and to introduce yourself. You pay a fee when a customer shortlists you, even if you don't get the job.",
    groups: HOME,
  },
  {
    id: "checkatrade",
    name: "Checkatrade",
    url: "https://join.checkatrade.com/pricing",
    how: "Customers find your profile, or you pick local jobs from its Opportunities Board. Up to 3 trades can take each job on the board.",
    cost: "Free basic profile. You pay for each job you unlock on the board, or monthly for a plan.",
    groups: HOME,
  },
  {
    id: "myjobquote",
    name: "MyJobQuote",
    url: "https://www.myjobquote.co.uk/tradespeople",
    how: "Get matching jobs by text and email, then choose which to take.",
    cost: "You buy the leads you want with credits, or pay for a monthly membership.",
    groups: HOME,
  },
  {
    id: "trustatrader",
    name: "TrustATrader",
    url: "https://www.trustatrader.com/join-us",
    how: "Customers in your area find your profile and get in touch.",
    cost: "£100 + VAT a month on a 12-month agreement. No charge for each lead.",
    groups: HOME,
  },
  {
    id: "airtasker",
    name: "Airtasker",
    url: "https://www.airtasker.com/uk/earn-money/",
    how: "Make an offer on jobs people post. Good for smaller, one-off jobs.",
    cost: "Free to join. Airtasker keeps 12.5% to 20% + VAT of what you earn on each job.",
    groups: HOME,
  },
  {
    id: "contracts-finder",
    name: "Contracts Finder",
    url: "https://www.contractsfinder.service.gov.uk/",
    how: "Government and council contracts in England, such as repairs, cleaning and grounds work. Best for bigger jobs.",
    cost: "Free to search, and free email alerts once you register. It's run by the government.",
    groups: HOME,
  },
];

/** The sites that suit what they do. Someone with several trades sees every match, and an unknown trade sees them all. */
export function jobSitesFor(trade: string | null | undefined): JobSite[] {
  const names = (trade ?? "").split(/\s*(?:&|,)\s*/).filter(Boolean);
  const groups = [findTrade(trade ?? ""), ...names.map((n) => findTrade(n))].flatMap((t) => (t ? [t.group] : []));
  if (!groups.length) return JOB_SITES;
  return JOB_SITES.filter((s) => !s.groups || s.groups.some((g) => groups.includes(g)));
}
