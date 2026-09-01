"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/**
 * MVP item 9. Subscribes to this trip's rows and refreshes the server
 * components on any change, so the other person's edit shows up here without a
 * reload — and the balance that comes back is recomputed, never patched.
 */
export default function RealtimeSync({ tripId }: { tripId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    // A single edit touches several tables; coalesce the refreshes.
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 150);
    };

    (async () => {
      // Hand the user's token to the realtime socket BEFORE subscribing.
      // supabase-js does this itself on INITIAL_SESSION, but that is a race:
      // subscribing first joins the socket unauthenticated, RLS then matches
      // nothing, and the channel sits there connected and silently receiving
      // no events — which looks exactly like realtime being broken.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;

      channel = supabase.channel(`trip:${tripId}`);

      for (const table of ["expenses", "settlements", "activity_log"]) {
        channel.on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table,
            filter: `trip_id=eq.${tripId}`,
          },
          refresh,
        );
      }

      // expense_splits has no trip_id; RLS already limits it to this trip.
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "expense_splits" },
        refresh,
      );

      channel.subscribe((status, err) => {
        if (process.env.NODE_ENV !== "production") {
          // Makes a silent failure visible instead of leaving you guessing.
          console.log(`[TripSplit realtime] ${status}`, err ?? "");
        }
      });
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [tripId, router]);

  return null;
}
