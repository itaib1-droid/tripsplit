"use client";

import { useOfflineQueue } from "./OfflineQueueProvider";

/**
 * Shows the offline write queue: pending items (optimistic — "waiting to sync")
 * and failed items (poison), each with Retry / Discard so a permanent rejection
 * is a resolvable dead-end rather than a silent loss (scenario S4). App-wide,
 * so a queued write is visible wherever you are.
 */
export default function OfflineQueueStatus() {
  const { pending, failed, retry, discard } = useOfflineQueue();
  if (pending.length === 0 && failed.length === 0) return null;

  return (
    <div
      // Above the FAB (bottom-24) so it never overlaps it, and pointer-events
      // off so the container can never intercept a tap meant for the button
      // beneath it; the interactive bits below opt back in.
      className="pointer-events-none fixed inset-x-0 bottom-44 z-[55] flex flex-col items-center gap-2 px-4"
      role="status"
      aria-live="polite"
    >
      {pending.map((w) => (
        <div
          key={w.clientToken}
          data-testid="queued-pending"
          className="liquid-glass flex w-full max-w-md items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm text-gray-200"
        >
          <span aria-hidden className="animate-pulse">
            ⟳
          </span>
          <span className="truncate">Waiting to sync: {w.description}</span>
        </div>
      ))}

      {failed.map((w) => (
        <div
          key={w.clientToken}
          data-testid="queued-failed"
          className="pointer-events-auto flex w-full max-w-md flex-col gap-1 rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-2 text-sm text-red-100 backdrop-blur"
        >
          <span className="truncate">
            Couldn’t save “{w.description}”
            {w.lastError ? ` — ${w.lastError}` : ""}
          </span>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => retry(w.clientToken)}
              className="font-medium text-white underline"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => discard(w.clientToken)}
              className="text-red-200 underline"
            >
              Discard
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
