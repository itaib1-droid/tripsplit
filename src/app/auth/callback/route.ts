import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Lands the links Supabase emails (password recovery, and confirmations).
 * Supabase sends the browser here with a one-time `code`; we exchange it for a
 * session cookie, then forward to wherever the flow should continue.
 *
 * `next` is only ever an in-app path, so a tampered link can't bounce the
 * freshly-authenticated user off to another site.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/";
  const next =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // No code, or the exchange failed (expired / already used link).
  return NextResponse.redirect(
    `${origin}/forgot-password?error=${encodeURIComponent(
      "That link didn't work — it may have expired. Request a new one.",
    )}`,
  );
}
