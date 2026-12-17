import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/**
 * Email confirmation and password-reset links land here. Supabase sends
 * either a ?code= (the default) or a ?token_hash=&type= (if an email template
 * builds its own link), so both are handled.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const fallback = type === "recovery" ? "/?auth=reset" : "/app";
  const next = params.get("next") ?? fallback;
  const supabase = await createClient();
  if (code) {
    await supabase.auth.exchangeCodeForSession(code);
  } else if (tokenHash && type) {
    await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  }
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : fallback;
  return NextResponse.redirect(new URL(safeNext, request.url));
}
