import "server-only";
import { env } from "@/lib/env";

/**
 * Companies House public data API (free). Used at sign-up when the owner says
 * they're a limited company: they pick their company, and we check it's live.
 * https://developer.company-information.service.gov.uk/
 */
export type CompanyMatch = { number: string; name: string; status: string; address: string; created: string | null };

async function ch<T>(path: string): Promise<T | null> {
  const key = env.companiesHouseKey();
  if (!key) throw new Error("COMPANIES_HOUSE_API_KEY is not set");
  const res = await fetch(`https://api.company-information.service.gov.uk/${path}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` },
    signal: AbortSignal.timeout(10_000),
    next: { revalidate: 3600 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Companies House error ${res.status}`);
  return (await res.json()) as T;
}

/** "07712345" or "sc123456" → "07712345" / "SC123456"; null if it can't be a company number. */
export function normaliseCompanyNumber(value: string): string | null {
  const v = value.replace(/\s+/g, "").toUpperCase();
  if (/^\d{1,8}$/.test(v)) return v.padStart(8, "0");
  if (/^[A-Z]{2}\d{6}$/.test(v)) return v;
  return null;
}

export async function searchCompanies(query: string): Promise<CompanyMatch[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const byNumber = normaliseCompanyNumber(q);
  if (byNumber) {
    const one = await getCompany(byNumber);
    if (one) return [one];
  }
  type Item = { company_number: string; title: string; company_status?: string; address_snippet?: string; date_of_creation?: string };
  const res = await ch<{ items?: Item[] }>(`search/companies?q=${encodeURIComponent(q)}&items_per_page=6`);
  return (res?.items ?? []).map((i) => ({
    number: i.company_number,
    name: i.title,
    status: i.company_status ?? "unknown",
    address: i.address_snippet ?? "",
    created: i.date_of_creation ?? null,
  }));
}

export async function getCompany(number: string): Promise<CompanyMatch | null> {
  type Profile = {
    company_number: string;
    company_name: string;
    company_status?: string;
    date_of_creation?: string;
    registered_office_address?: Record<string, string | undefined>;
  };
  const p = await ch<Profile>(`company/${encodeURIComponent(number)}`);
  if (!p) return null;
  const a = p.registered_office_address ?? {};
  return {
    number: p.company_number,
    name: p.company_name,
    status: p.company_status ?? "unknown",
    address: [a.address_line_1, a.locality, a.postal_code].filter(Boolean).join(", "),
    created: p.date_of_creation ?? null,
  };
}

/** Companies that can trade. Dissolved, liquidated and similar can't sign up as that company. */
export function companyCanTrade(status: string): boolean {
  return status === "active" || status === "open" || status === "voluntary-arrangement";
}
