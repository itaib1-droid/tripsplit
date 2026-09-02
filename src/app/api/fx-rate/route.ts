import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isCurrencyCode } from "@/lib/currencies";
import { fetchLiveRate } from "@/lib/fx";

/**
 * Same-origin proxy the Add Expense form calls to preview the live rate.
 * Requires a signed-in user, so it is not an open FX proxy. The authoritative
 * rate is fetched again server-side when the expense is actually saved.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  if (!isCurrencyCode(from) || !isCurrencyCode(to)) {
    return NextResponse.json({ error: "bad currency" }, { status: 400 });
  }

  const live = await fetchLiveRate(from, to);
  if (!live) {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }

  return NextResponse.json(live);
}
