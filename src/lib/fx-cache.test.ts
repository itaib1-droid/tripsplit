import { beforeEach, describe, expect, it } from "vitest";
import { cacheRate, getCachedRate } from "./fx-cache";

// Minimal in-memory localStorage so the cache can be tested in the node env.
beforeEach(() => {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  } as Storage;
});

describe("fx-cache", () => {
  it("round-trips a cached rate", () => {
    cacheRate("USD", "ILS", "3.72", "2026-10-01");
    const hit = getCachedRate("USD", "ILS");
    expect(hit?.rate).toBe("3.72");
    expect(hit?.date).toBe("2026-10-01");
    expect(hit?.cachedAt).toBeGreaterThan(0);
  });

  it("returns null for a currency never cached", () => {
    expect(getCachedRate("JPY", "ILS")).toBeNull();
  });

  it("treats same-currency as rate 1 without touching storage", () => {
    expect(getCachedRate("ILS", "ILS")?.rate).toBe("1");
  });

  it("keeps rates distinct per currency pair", () => {
    cacheRate("USD", "ILS", "3.72", "2026-10-01");
    cacheRate("EUR", "ILS", "4.05", "2026-10-01");
    expect(getCachedRate("USD", "ILS")?.rate).toBe("3.72");
    expect(getCachedRate("EUR", "ILS")?.rate).toBe("4.05");
  });

  it("never throws when storage is unavailable", () => {
    // Simulate blocked storage (private mode).
    globalThis.localStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(() => cacheRate("USD", "ILS", "3.72", "2026-10-01")).not.toThrow();
    expect(getCachedRate("USD", "ILS")).toBeNull();
  });
});
