/**
 * Live foreign-exchange rates, fetched server-side from Frankfurter
 * (frankfurter.dev — ECB reference rates, no API key).
 *
 * Server-only: Frankfurter sends no CORS header, so the browser reaches it
 * through /api/fx-rate rather than directly. Rates are cached for 30 minutes;
 * ECB updates once a business day, so this is plenty fresh and keeps us well
 * clear of hammering a free service.
 */
import { isCurrencyCode } from "./currencies";

const BASE_URL = "https://api.frankfurter.dev/v1/latest";
const TIMEOUT_MS = 6000;
const CACHE_SECONDS = 1800;

export type LiveRate = {
  /** Units of `to` per one unit of `from`, as a precise string. */
  rate: string;
  /** The ECB reference date the rate is from (YYYY-MM-DD). */
  date: string;
};

/**
 * Current rate from `from` to `to`, or null if the lookup fails for any reason
 * (network, timeout, unexpected shape). Callers fall back to the last known
 * rate — never to a guess.
 */
export async function fetchLiveRate(
  from: string,
  to: string,
): Promise<LiveRate | null> {
  if (!isCurrencyCode(from) || !isCurrencyCode(to)) return null;
  if (from === to) return { rate: "1", date: new Date().toISOString().slice(0, 10) };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const url = `${BASE_URL}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      next: { revalidate: CACHE_SECONDS },
    });
    if (!res.ok) return null;

    const data: unknown = await res.json();
    const rateValue =
      typeof data === "object" && data !== null
        ? (data as { rates?: Record<string, unknown> }).rates?.[to]
        : undefined;
    const dateValue =
      typeof data === "object" && data !== null
        ? (data as { date?: unknown }).date
        : undefined;

    if (typeof rateValue !== "number" || !Number.isFinite(rateValue) || rateValue <= 0) {
      return null;
    }

    return {
      // Full precision, no float formatting surprises — money.ts parses this.
      rate: String(rateValue),
      date: typeof dateValue === "string" ? dateValue : new Date().toISOString().slice(0, 10),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
