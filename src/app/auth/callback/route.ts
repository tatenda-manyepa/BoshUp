import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { safeNext } from "@/lib/safe-next";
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
  const next = safeNext(params.get("next"), fallback);
  const supabase = await createClient();
  let failed = !(code || (tokenHash && type));
  if (code) {
    failed = Boolean((await supabase.auth.exchangeCodeForSession(code)).error);
  } else if (tokenHash && type) {
    failed = Boolean((await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error);
  }
  if (failed && !next.startsWith("/?auth=reset")) {
    // A link opened on a different phone or browser from the sign-up can't log
    // them in there, but a code means Supabase did confirm the email.
    const login = new URL("/", request.url);
    login.searchParams.set("auth", "login");
    login.searchParams.set("next", next);
    login.searchParams.set("link", code ? "confirmed" : "expired");
    return NextResponse.redirect(login);
  }
  return NextResponse.redirect(new URL(next, request.url));
}
