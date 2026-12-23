import { ImageResponse } from "next/og";
import { qrPath } from "@/components/qr-code";
import { cardLink, loadCard } from "@/lib/cards/load";
import { fileName, initials, plainText, type BusinessCard } from "@/lib/cards/rules";
import { BRICOLAGE_800, BRICOLAGE_800_EXT, INTER_500, INTER_500_EXT, INTER_700, INTER_700_EXT } from "@/lib/cards/fonts";

export const dynamic = "force-dynamic";

const font = (base64: string) => Uint8Array.from(Buffer.from(base64, "base64")).buffer;

/** Fetched here so a missing picture leaves initials (or plain navy), not a broken card. */
async function picture(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return `data:${res.headers.get("content-type") ?? "image/jpeg"};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

/** The card as a picture to download, send or print. The QR code opens the live card. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const found = await loadCard((await params).token);
  if (!found) return new Response("Not found", { status: 404 });
  const { card, pictures, book } = found;
  const [main, work] = await Promise.all([picture(pictures.main), picture(pictures.work)]);
  const view = new URL(request.url).searchParams.has("view");
  // Emoji and scripts our fonts don't have are looked up online while drawing. If that fails, draw it without them.
  const image = await draw(card, main, work, Boolean(book)).catch(() =>
    draw({ ...card, name: plainText(card.name) || (card.business_name && plainText(card.business_name)) || "Business card", role: card.role && plainText(card.role), business_name: card.business_name && plainText(card.business_name), tagline: card.tagline && plainText(card.tagline) }, main, work, Boolean(book)),
  );
  return new Response(image, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": view ? "public, max-age=3600" : "no-store",
      "Content-Disposition": `${view ? "inline" : "attachment"}; filename="${fileName(card.name)}-card.png"`,
    },
  });
}

/** Resolves once the whole picture is drawn, so a failure can be caught before anything is sent. */
function draw(card: BusinessCard, main: string | null, work: string | null, canBook: boolean): Promise<ArrayBuffer> {
  const business = card.business_name && card.business_name.trim().toLowerCase() !== card.name.trim().toLowerCase() ? card.business_name : null;
  const qr = qrPath(cardLink(card.token));
  const heading = business ?? card.tagline ?? "";
  const about = [card.role, work ? business : null].filter(Boolean).join(" · ");
  const tagline = work ? card.tagline : null;
  const clip = (lines: number) => ({ display: "block", lineClamp: lines, wordBreak: "break-word" as const });

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", color: "#0d213d", fontFamily: "Inter, Inter Ext", fontWeight: 500 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 1080, height: 500, background: "#0d213d", color: "#ffffff", position: "relative", overflow: "hidden" }}>
          {work ? (
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
            <img src={work} width={1080} height={500} style={{ objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", padding: "84px 72px" }}>
              <div style={{ position: "absolute", right: -300, top: -220, width: 640, height: 640, borderRadius: 640, border: "84px solid #21406a" }} />
              <div style={{ ...clip(2), width: 860, fontFamily: "Bricolage, Bricolage Ext", fontWeight: 800, fontSize: heading.length > 26 ? 66 : 82, lineHeight: 1.05, letterSpacing: "-0.03em" }}>{heading}</div>
              {business && card.tagline && <div style={{ ...clip(2), width: 780, marginTop: 24, fontSize: 36, color: "#c7d2e3" }}>{card.tagline}</div>}
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "0 72px 56px" }}>
          {main ? (
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
            <img src={main} width={260} height={260} style={{ marginTop: -130, borderRadius: 68, border: "14px solid #ffffff", background: "#ffffff", objectFit: "cover" }} />
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 260, height: 260, marginTop: -130, borderRadius: 68, border: "14px solid #ffffff", background: "#ffd43b", fontFamily: "Bricolage, Bricolage Ext", fontWeight: 800, fontSize: 88 }}>{initials(card.name)}</div>
          )}
          <div style={{ ...clip(2), marginTop: 34, fontFamily: "Bricolage, Bricolage Ext", fontWeight: 800, fontSize: card.name.length > 20 ? 66 : 86, lineHeight: 1.05, letterSpacing: "-0.035em" }}>{card.name}</div>
          {about && <div style={{ ...clip(1), marginTop: 16, fontSize: 38, color: "#5d6b80" }}>{about}</div>}
          {tagline && <div style={{ ...clip(1), marginTop: 6, fontSize: 34, color: "#5d6b80" }}>{tagline}</div>}
          <div style={{ display: "flex", marginTop: "auto", alignItems: "center", justifyContent: "space-between", borderTop: "3px solid #e3e8ef", paddingTop: 40 }}>
            <div style={{ display: "flex", flexDirection: "column", width: 600 }}>
              {card.phone && <div style={{ fontWeight: 700, fontSize: 44 }}>{card.phone}</div>}
              {card.email && <div style={{ ...clip(2), marginTop: 10, fontSize: card.email.length > 28 ? 28 : 34 }}>{card.email}</div>}
              <div style={{ marginTop: 28, fontSize: 28, color: "#5d6b80" }}>{canBook ? "Scan to save my details or book" : "Scan to save my details"}</div>
            </div>
            <svg width={280} height={280} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges">
              <path d={qr.d} fill="#0d213d" />
            </svg>
          </div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      fonts: [
        { name: "Inter", data: font(INTER_500), weight: 500 },
        { name: "Inter Ext", data: font(INTER_500_EXT), weight: 500 },
        { name: "Inter", data: font(INTER_700), weight: 700 },
        { name: "Inter Ext", data: font(INTER_700_EXT), weight: 700 },
        { name: "Bricolage", data: font(BRICOLAGE_800), weight: 800 },
        { name: "Bricolage Ext", data: font(BRICOLAGE_800_EXT), weight: 800 },
      ],
    },
  ).arrayBuffer();
}
