import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Always run fresh and never cache — an uptime monitor must see live status.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Liveness + dependency check for uptime monitoring. Does a real (anonymous)
 * round-trip to the database via the public `currencies` reference table, so a
 * 200 means "the app is up AND can reach Postgres", which is what actually
 * matters when something breaks on a partner's phone.
 */
export async function GET() {
  const started = Date.now();
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("currencies").select("code").limit(1);
    if (error) throw error;
    return NextResponse.json(
      { status: "ok", db: "up", ms: Date.now() - started },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { status: "degraded", db: "down" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
