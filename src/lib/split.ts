/**
 * Split calculation. Pure — no React, no Supabase.
 *
 * Every function here guarantees the returned shares sum to EXACTLY the total.
 * That invariant is what keeps the derived balance from ever drifting.
 */
import { assertMinor, parseAmountToMinor } from "./money";

export type SplitMethod = "equal" | "custom" | "percentage" | "shares";

/**
 * The split methods offered in the UI. "shares" was removed; the SplitMethod
 * type and computeSplit still handle it so any legacy row keeps rendering, but
 * it can no longer be chosen.
 */
export const SPLIT_METHODS: { id: SplitMethod; label: string; hint: string }[] = [
  { id: "equal", label: "Equally", hint: "Split down the middle" },
  { id: "custom", label: "Amounts", hint: "Type each person's amount" },
  { id: "percentage", label: "Percent", hint: "e.g. 70 / 30" },
];

export const DEFAULT_SPLIT_METHOD: SplitMethod = "equal";

export function isSplitMethod(value: string): value is SplitMethod {
  return SPLIT_METHODS.some((m) => m.id === value);
}

/** Widen to include the retired "shares" method, for reading legacy rows. */
export function isStoredSplitMethod(value: string): value is SplitMethod {
  return isSplitMethod(value) || value === "shares";
}

/**
 * Distribute `total` across `weights` proportionally, using the
 * largest-remainder (Hamilton) method so the parts always sum to `total`.
 *
 * Ties go to the earlier index, which makes the result deterministic — the
 * same expense always splits the same way, on any device.
 */
export function allocateByWeights(total: number, weights: number[]): number[] {
  assertMinor(total, "total");
  if (total < 0) throw new Error("allocateByWeights expects a non-negative total");
  if (weights.length === 0) return [];
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new Error("weights must be non-negative safe integers");
  }

  const totalWeight = weights.reduce((a, b) => a + b, 0);
  if (totalWeight === 0) return allocateEqually(total, weights.length);

  const bigTotal = BigInt(total);
  const bigWeight = BigInt(totalWeight);

  const base: number[] = [];
  const remainders: { index: number; remainder: bigint }[] = [];
  let assigned = 0;

  weights.forEach((weight, index) => {
    const numerator = bigTotal * BigInt(weight);
    const share = Number(numerator / bigWeight);
    base[index] = share;
    assigned += share;
    remainders.push({ index, remainder: numerator % bigWeight });
  });

  let leftover = total - assigned;
  remainders.sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });

  for (let i = 0; i < remainders.length && leftover > 0; i++) {
    base[remainders[i].index] += 1;
    leftover -= 1;
  }

  return base;
}

/** Even split; the first `total % n` people absorb the odd minor units. */
export function allocateEqually(total: number, n: number): number[] {
  assertMinor(total, "total");
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const leftover = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < leftover ? 1 : 0));
}

export type SplitComputation = {
  /** Per-person minor amounts, index-aligned with the people passed in. */
  shares: number[] | null;
  /** Human-readable validation problem, or null when the split is valid. */
  error: string | null;
};

export type SplitValues = string[];

/**
 * Compute per-person shares for a split method, live as the user types.
 *
 * `values` is index-aligned with the people:
 *  - equal      -> ignored
 *  - custom     -> amount strings in the expense currency
 *  - percentage -> percentages, up to 2dp, must total 100
 *  - shares     -> non-negative whole numbers, at least one above zero
 */
export function computeSplit(
  method: SplitMethod,
  totalMinor: number,
  values: SplitValues,
  decimals = 2,
): SplitComputation {
  const n = values.length;
  if (n === 0) return { shares: null, error: "No people on this trip yet" };
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) {
    return { shares: null, error: "Enter an amount first" };
  }

  switch (method) {
    case "equal":
      return { shares: allocateEqually(totalMinor, n), error: null };

    case "custom": {
      const parsed = values.map((v) => parseAmountToMinor(v, decimals));
      if (parsed.some((p) => p === null)) {
        return { shares: null, error: "Enter an amount for each person" };
      }
      const amounts = parsed as number[];
      const sum = amounts.reduce((a, b) => a + b, 0);
      if (sum !== totalMinor) {
        const diff = totalMinor - sum;
        const off = Math.abs(diff) / 10 ** decimals;
        return {
          shares: null,
          error:
            diff > 0
              ? `${off.toFixed(decimals)} left to assign`
              : `${off.toFixed(decimals)} over the total`,
        };
      }
      return { shares: amounts, error: null };
    }

    case "percentage": {
      // Percentages are handled in basis points so 33.33% stays exact.
      const parsed = values.map((v) => parseAmountToMinor(v, 2));
      if (parsed.some((p) => p === null)) {
        return { shares: null, error: "Enter a percentage for each person" };
      }
      const bps = parsed as number[];
      const sum = bps.reduce((a, b) => a + b, 0);
      if (sum !== 10000) {
        const pct = (sum / 100).toFixed(2).replace(/\.00$/, "");
        return { shares: null, error: `Percentages add up to ${pct}%, not 100%` };
      }
      return { shares: allocateByWeights(totalMinor, bps), error: null };
    }

    case "shares": {
      const parsed = values.map((v) => {
        const trimmed = v.trim();
        if (!/^\d+$/.test(trimmed)) return null;
        const num = Number(trimmed);
        return Number.isSafeInteger(num) ? num : null;
      });
      if (parsed.some((p) => p === null)) {
        return { shares: null, error: "Shares must be whole numbers" };
      }
      const weights = parsed as number[];
      if (weights.reduce((a, b) => a + b, 0) === 0) {
        return { shares: null, error: "Give at least one person a share" };
      }
      return { shares: allocateByWeights(totalMinor, weights), error: null };
    }
  }
}

/** Label shown on an expense row, e.g. "Split equally". */
export function describeSplit(method: SplitMethod): string {
  switch (method) {
    case "equal":
      return "Split equally";
    case "shares":
      return "Split by shares";
    case "percentage":
      return "Split by percentage";
    case "custom":
      return "Custom split";
  }
}

/**
 * Rebuild the editable per-person input strings for the edit screen, from the
 * stored money shares. Only "custom" and "percentage" have per-person inputs.
 *
 * For percentage we cannot recover the exact figures once they were rounded to
 * money, so we re-derive them with largest-remainder in basis points: the
 * result reflects the stored ratio and is guaranteed to sum to exactly 100.
 * A legacy "shares" expense is reconstructed as custom money amounts, since
 * shares can no longer be chosen.
 */
export function splitInputsFromShares(
  storedMethod: SplitMethod,
  shareMinors: number[],
  moneyString: (minor: number) => string,
): { method: SplitMethod; values: string[] } {
  if (storedMethod === "percentage") {
    const total = shareMinors.reduce((a, b) => a + b, 0);
    const bps = total > 0 ? allocateByWeights(10000, shareMinors) : shareMinors.map(() => 0);
    return {
      method: "percentage",
      values: bps.map((b) => (b / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1")),
    };
  }
  // equal / custom / legacy shares -> money amounts, method coerced to a
  // selectable one.
  return {
    method: storedMethod === "equal" ? "equal" : "custom",
    values: shareMinors.map(moneyString),
  };
}
