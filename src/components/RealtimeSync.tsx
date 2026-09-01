"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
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
    let timer: ReturnType<typeof setTimeout> | null = null;

    // A single edit touches several tables; coalesce the refreshes.
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 150);
    };

    const channel = supabase.channel(`trip:${tripId}`);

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

    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [tripId, router]);

  return null;
}
