"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps the Trip List live: a new trip either partner creates appears at once,
 * and each card's balance snapshot updates as expenses/settlements change.
 * RLS scopes what the client receives, so unfiltered expense/settlement
 * subscriptions still only deliver this partnership's rows.
 */
export default function TripListRealtime({
  partnershipId,
}: {
  partnershipId: string;
}) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 200);
    };

    (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;

      channel = supabase.channel(`partnership:${partnershipId}`);
      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "trips",
          filter: `partnership_id=eq.${partnershipId}`,
        },
        refresh,
      );
      for (const table of ["expenses", "settlements"]) {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          refresh,
        );
      }
      channel.subscribe();
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [partnershipId, router]);

  return null;
}
