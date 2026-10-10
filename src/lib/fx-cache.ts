/**
 * Client-side cache of foreign-exchange rates, so an expense in a foreign
 * currency can still be entered offline.
 *
 * Every time the expense form successfully fetches a rate from /api/fx-rate
 * (online), it writes it here. Offline, the form reads the cached rate and
 * marks the expense's rate as approximate — and, crucially, the rate SHOWN
 * offline is the rate that gets saved on sync (no silent re-resolution).
 *
 * localStorage, not IndexedDB: rates are tiny, per-device, and disposable.
 * Every access is guarded — private mode / blocked storage must not throw.
 */
export type CachedRate = { rate: string; date: string; cachedAt: number };

const PREFIX = "tripsplit:fxrate:";
const keyFor = (from: string, to: string) => `${PREFIX}${from}:${to}`;

export function cacheRate(from: string, to: string, rate: string, date: string): void {
  try {
    localStorage.setItem(
      keyFor(from, to),
      JSON.stringify({ rate, date, cachedAt: Date.now() }),
    );
  } catch {
    // Best-effort: private mode, quota, or no storage. Offline FX just won't
    // be available for this currency, which the form handles.
  }
}

export function getCachedRate(from: string, to: string): CachedRate | null {
  if (from === to) {
    return { rate: "1", date: new Date().toISOString().slice(0, 10), cachedAt: Date.now() };
  }
  try {
    const raw = localStorage.getItem(keyFor(from, to));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedRate>;
    if (typeof parsed?.rate === "string" && typeof parsed?.date === "string") {
      return {
        rate: parsed.rate,
        date: parsed.date,
        cachedAt: typeof parsed.cachedAt === "number" ? parsed.cachedAt : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}
