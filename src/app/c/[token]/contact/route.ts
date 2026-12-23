import { cardLink, loadCard } from "@/lib/cards/load";
import { fileName, vCard } from "@/lib/cards/rules";

export const dynamic = "force-dynamic";

/** "Save contact": a contact file that phones open in their contacts app. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const found = await loadCard((await params).token);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(vCard(found.card, cardLink(found.card.token)), {
    headers: { "Content-Type": "text/vcard; charset=utf-8", "Content-Disposition": `attachment; filename="${fileName(found.card.name)}.vcf"`, "Cache-Control": "no-store" },
  });
}
