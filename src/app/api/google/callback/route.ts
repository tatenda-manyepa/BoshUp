import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/auth";
import { connectFromCode, readState } from "@/lib/google-calendar";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Google sends the owner back here after they allow access. */
export async function GET(request: NextRequest) {
  const { business, userId } = await requireOwner();
  const params = request.nextUrl.searchParams;
  const back = (result: string) => NextResponse.redirect(new URL(`/app/settings/hours?google=${result}`, request.url));
  if (params.get("error")) return back("cancelled");
  const state = readState(params.get("state") ?? "");
  const code = params.get("code");
  if (!state || !code || state.b !== business.id || state.u !== userId) return back("error");
  try {
    await connectFromCode(createAdminClient(), business.id, userId, code);
  } catch (err) {
    console.error("Google connect failed", err);
    return back("error");
  }
  return back("done");
}
