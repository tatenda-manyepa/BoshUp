import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Business } from "@/lib/types";
import { logoUrl } from "@/lib/whatsapp/branding";

export const dynamic = "force-dynamic";

/**
 * The welcome card a customer gets with their first reply on WhatsApp:
 * the business logo (or initials), name and trade, in BoshUp! colours.
 * Public, because WhatsApp fetches it by link. Shows nothing private.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const { data: b } = await createAdminClient()
    .from("businesses")
    .select("id, name, trade, business_type, agent_name, logo_path")
    .eq("id", id)
    .maybeSingle<Pick<Business, "id" | "name" | "trade" | "business_type" | "agent_name" | "logo_path">>();
  if (!b) return new Response("Not found", { status: 404 });

  const logo = logoUrl(b);
  const trade = (b.trade || b.business_type.replace(/_/g, " ")).replace(/\b\w/g, (c) => c.toUpperCase());
  const initials = b.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const assistant = b.agent_name || "Jo";
  const nameSize = b.name.length > 28 ? 52 : b.name.length > 18 ? 64 : 76;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0d213d", color: "white", padding: 64 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 48, flex: 1 }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" width={260} height={260} style={{ borderRadius: 40, objectFit: "cover", background: "white", border: "6px solid #ffd43b" }} />
          ) : (
            <div style={{ width: 260, height: 260, borderRadius: 40, background: "#ffd43b", color: "#0d213d", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 110, fontWeight: 800 }}>
              {initials || "B!"}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ fontSize: nameSize, fontWeight: 800, lineHeight: 1.05 }}>{b.name}</div>
            <div style={{ fontSize: 36, color: "#c7d2e3", marginTop: 16 }}>{trade}</div>
            <div style={{ display: "flex", marginTop: 36 }}>
              <div style={{ background: "#ffd43b", color: "#0d213d", borderRadius: 999, padding: "14px 30px", fontSize: 30, fontWeight: 700 }}>
                {`Book with ${assistant}, our AI assistant`}
              </div>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 24, color: "#8fa3c0" }}>
          <div>Reply any time. We&apos;ll get you booked in.</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ background: "#ffd43b", color: "#0d213d", borderRadius: 10, padding: "2px 10px", fontWeight: 800 }}>B!</div>
            <div>BoshUp!</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
