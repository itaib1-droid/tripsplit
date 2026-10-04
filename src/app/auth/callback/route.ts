import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/observe";

/**
 * Lands the links Supabase emails (password recovery, and confirmations) and
 * turns them into a session cookie, then forwards to where the flow continues.
 *
 * Supabase can send either shape depending on the configured flow:
 *   - PKCE:        ?code=<one-time code>        -> exchangeCodeForSession
 *   - OTP/verify:  ?token_hash=<hash>&type=...  -> verifyOtp
 * We handle both so the reset link works regardless.
 *
 * `next` is only ever an in-app path, so a tampered link can't bounce the
 * freshly-authenticated user off to another site.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextParam = searchParams.get("next") ?? "/";
  const next =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    reportError("auth_callback_code_exchange_failed", error);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    reportError("auth_callback_verify_otp_failed", error, { type });
  }

  // No usable token, or verification failed (expired / already used link).
  return NextResponse.redirect(
    `${origin}/forgot-password?error=${encodeURIComponent(
      "That link didn't work — it may have expired. Request a new one.",
    )}`,
  );
}
