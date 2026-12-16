import { NextResponse, type NextRequest } from "next/server";
import { requireBusiness } from "@/lib/auth";
import { MEDIA_BUCKET } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * A customer's photo, voice note, video or document, for the signed-in owner.
 * The link stays the same (so the Inbox doesn't reload it), and sends the
 * browser on to a short-lived private link from storage.
 */
export async function GET(request: NextRequest) {
  const { business } = await requireBusiness();
  const path = request.nextUrl.searchParams.get("path") ?? "";
  // Only this business's own files.
  if (!path.startsWith(`${business.id}/`) || path.includes("..")) return new NextResponse("Not found", { status: 404 });
  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data, error } = await createAdminClient()
    .storage.from(MEDIA_BUCKET)
    .createSignedUrl(path, 600, download ? { download: true } : undefined);
  if (error || !data) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
