"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { allWrites, putWrite, removeWrite } from "@/lib/offline-db";
import {
  classifyFailure,
  decideNext,
  type QueuedWrite,
  type ReplayError,
} from "@/lib/offline-queue";

type QueueContextValue = {
  /** Health-probe-backed connectivity — NOT navigator.onLine (which lies). */
  online: boolean;
  pending: QueuedWrite[];
  failed: QueuedWrite[];
  enqueue: (write: QueuedWrite) => Promise<void>;
  retry: (clientToken: string) => Promise<void>;
  discard: (clientToken: string) => Promise<void>;
};

const QueueContext = createContext<QueueContextValue | null>(null);

export function useOfflineQueue(): QueueContextValue {
  const ctx = useContext(QueueContext);
  if (!ctx) throw new Error("useOfflineQueue must be used within OfflineQueueProvider");
  return ctx;
}

/** A real round-trip, not navigator.onLine: confirms we can reach the DB. */
async function probeHealth(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch("/api/health", {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

type RpcOutcome = { ok: true } | { ok: false; error: ReplayError };

async function tryRpc(
  supabase: ReturnType<typeof createClient>,
  write: QueuedWrite,
): Promise<RpcOutcome> {
  try {
    // rpc name + args are a validated union built by offline-mutations; the
    // typed client can't reconcile the dynamic pair, so cast at this one seam.
    const { error } = await supabase.rpc(write.rpc as never, write.args as never);
    return error ? { ok: false, error } : { ok: true };
  } catch (e) {
    return { ok: false, error: e as ReplayError };
  }
}

const errMsg = (e: ReplayError): string =>
  (e && typeof e === "object" && "message" in e && typeof e.message === "string"
    ? e.message
    : String(e)) || "Unknown error";

export default function OfflineQueueProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [writes, setWrites] = useState<QueuedWrite[]>([]);
  const flushing = useRef(false);

  const refreshState = useCallback(async () => {
    try {
      setWrites(await allWrites());
    } catch {
      // IndexedDB unavailable (private mode / old browser) — degrade to no queue.
    }
  }, []);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  /**
   * Drain the queue in order. A transient failure is retried (bounded); an auth
   * failure refreshes the session and retries once; a permanent failure is
   * marked failed (poison) and the loop CONTINUES so one bad write never blocks
   * the rest. The client_token in each write's args makes every replay
   * idempotent, so retries can't duplicate.
   */
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      const supabase = createClient();
      let changed = false;
      for (const w of await allWrites()) {
        if (w.status !== "pending") continue;

        let outcome = await tryRpc(supabase, w);

        if (!outcome.ok && classifyFailure(outcome.error) === "auth") {
          // Decision #3: refresh then retry, never a silent drop.
          await supabase.auth.refreshSession();
          outcome = await tryRpc(supabase, w);
        }

        if (outcome.ok) {
          await removeWrite(w.clientToken);
          changed = true;
          continue;
        }

        // Still failing. Classify (treat a lingering auth error as transient so
        // we don't refresh-loop), then decide retry vs give-up.
        const cls = classifyFailure(outcome.error);
        const next = decideNext(w, cls === "auth" ? "transient" : cls);
        await putWrite({
          ...w,
          attempts: w.attempts + 1,
          lastError: errMsg(outcome.error),
          status: next.action === "fail" ? "failed" : "pending",
        });
        changed = true;
      }
      if (changed) {
        await refreshState();
        router.refresh(); // synced rows now come from the server
      }
    } finally {
      flushing.current = false;
    }
  }, [refreshState, router]);

  // Reconnect detection. Trust navigator for OFFLINE (if the OS says we're off,
  // we are); VERIFY online with a health probe (navigator.onLine false-positives
  // on captive portals / dead links). The `online` event is only a hint to probe.
  useEffect(() => {
    let cancelled = false;

    const confirmOnline = async () => {
      const ok = await probeHealth();
      if (cancelled) return;
      setOnline(ok);
      if (ok) {
        const hasPending = (await allWrites()).some((w) => w.status === "pending");
        if (hasPending) flush();
      }
    };

    const goOffline = () => setOnline(false);

    confirmOnline();
    window.addEventListener("online", confirmOnline);
    window.addEventListener("focus", confirmOnline);
    document.addEventListener("visibilitychange", confirmOnline);
    window.addEventListener("offline", goOffline);
    const timer = setInterval(confirmOnline, 20000);

    return () => {
      cancelled = true;
      window.removeEventListener("online", confirmOnline);
      window.removeEventListener("focus", confirmOnline);
      document.removeEventListener("visibilitychange", confirmOnline);
      window.removeEventListener("offline", goOffline);
      clearInterval(timer);
    };
  }, [flush]);

  const enqueue = useCallback(
    async (write: QueuedWrite) => {
      await putWrite(write);
      await refreshState();
      // If the OS says we're offline, trust it — don't wait on a doomed probe.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOnline(false);
        return;
      }
      // Otherwise confirm with a real probe and flush immediately if reachable.
      const ok = await probeHealth();
      setOnline(ok);
      if (ok) flush();
    },
    [flush, refreshState],
  );

  const retry = useCallback(
    async (clientToken: string) => {
      const w = (await allWrites()).find((x) => x.clientToken === clientToken);
      if (!w) return;
      await putWrite({ ...w, status: "pending", attempts: 0, lastError: undefined });
      await refreshState();
      if (await probeHealth()) flush();
    },
    [flush, refreshState],
  );

  const discard = useCallback(
    async (clientToken: string) => {
      await removeWrite(clientToken);
      await refreshState();
    },
    [refreshState],
  );

  const value: QueueContextValue = {
    online,
    pending: writes.filter((w) => w.status === "pending"),
    failed: writes.filter((w) => w.status === "failed"),
    enqueue,
    retry,
    discard,
  };

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}
