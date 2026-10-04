"use client";

import { useEffect, useState } from "react";

/**
 * A small, honest status line when the device loses its connection. TripSplit
 * reads are always live (no stale balances are cached), so going offline means
 * the numbers can't refresh and new entries can't be saved yet — say so.
 */
export default function OfflineBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[60] flex justify-center px-4 pt-[env(safe-area-inset-top,0px)]"
    >
      <div className="mt-2 rounded-full border border-amber-400/30 bg-amber-500/15 px-4 py-1.5 text-xs text-amber-200 backdrop-blur">
        You’re offline — balances won’t update until you reconnect.
      </div>
    </div>
  );
}
