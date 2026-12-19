import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth";
import { authUrl, googleConfigured, signState } from "@/lib/google-calendar";

export const dynamic = "force-dynamic";

/** Start linking the owner's Google Calendar. */
export async function GET(request: Request) {
  const { business, userId } = await requireOwner();
  if (!googleConfigured()) return NextResponse.redirect(new URL("/app/settings/hours?google=unavailable", request.url));
  return NextResponse.redirect(authUrl(signState(business.id, userId)));
}
