/**
 * Property-based invariants for the pure money/split/balance engines.
 *
 * Where the example tests in *.test.ts pin down specific cases, these assert
 * the laws that must hold for EVERY input: splits always reconcile to the
 * total, conversions keep their sign and scale, and a trip's net balances
 * always cancel. fast-check generates hundreds of cases and shrinks any
 * failure to its minimal counterexample.
 *
 * Seeds are pinned so a run is deterministic and reproducible — a failure here
 * is always a real defect, never a flaky seed.
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  allocateByWeights,
  allocateEqually,
  computeSplit,
} from "./split";
import {
  convertMinor,
  minorToInputString,
  parseAmountToMinor,
} from "./money";
import {
  computeBalance,
  type BalanceExpense,
  type BalanceSettlement,
} from "./balance";

// Pinned so the suite is deterministic across runs and in CI.
const RUN = { seed: 0x5150, numRuns: 1000 } as const;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

// Monetary magnitudes large enough to break float math, small enough to keep
// every intermediate a safe integer.
const minorAmount = fc.integer({ min: 0, max: 1_000_000_000_000 });
const weight = fc.integer({ min: 0, max: 1_000_000 });

describe("allocateByWeights — invariants", () => {
  it("shares always sum to exactly the total", () => {
    fc.assert(
      fc.property(
        minorAmount,
        fc.array(weight, { minLength: 1, maxLength: 8 }),
        (total, weights) => {
          const shares = allocateByWeights(total, weights);
          expect(sum(shares)).toBe(total);
        },
      ),
      RUN,
    );
  });

  it("every share is a non-negative safe integer, index-aligned", () => {
    fc.assert(
      fc.property(
        minorAmount,
        fc.array(weight, { minLength: 1, maxLength: 8 }),
        (total, weights) => {
          const shares = allocateByWeights(total, weights);
          expect(shares).toHaveLength(weights.length);
          for (const s of shares) {
            expect(Number.isSafeInteger(s)).toBe(true);
            expect(s).toBeGreaterThanOrEqual(0);
          }
        },
      ),
      RUN,
    );
  });

  it("is deterministic — identical input gives identical output", () => {
    fc.assert(
      fc.property(
        minorAmount,
        fc.array(weight, { minLength: 1, maxLength: 8 }),
        (total, weights) => {
          expect(allocateByWeights(total, weights)).toEqual(
            allocateByWeights(total, weights),
          );
        },
      ),
      RUN,
    );
  });

  it("proportional weights never favour a later index on a tie", () => {
    // Equal weights => the leftover minor units land on the earliest people.
    fc.assert(
      fc.property(
        minorAmount,
        fc.integer({ min: 1, max: 8 }),
        (total, n) => {
          const shares = allocateByWeights(total, Array(n).fill(1));
          // non-increasing: each person gets >= the next.
          for (let i = 1; i < shares.length; i++) {
            expect(shares[i - 1]).toBeGreaterThanOrEqual(shares[i]);
          }
        },
      ),
      RUN,
    );
  });
});

describe("allocateEqually — invariants", () => {
  it("sums to the total and spreads within one minor unit", () => {
    fc.assert(
      fc.property(minorAmount, fc.integer({ min: 1, max: 8 }), (total, n) => {
        const shares = allocateEqually(total, n);
        expect(shares).toHaveLength(n);
        expect(sum(shares)).toBe(total);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }),
      RUN,
    );
  });
});

describe("computeSplit — shares reconcile to the total", () => {
  it("equal split always sums to the total", () => {
    fc.assert(
      fc.property(
        minorAmount,
        fc.integer({ min: 1, max: 6 }),
        (total, n) => {
          const r = computeSplit("equal", total, Array(n).fill(""));
          expect(r.error).toBeNull();
          expect(sum(r.shares!)).toBe(total);
        },
      ),
      RUN,
    );
  });

  it("a valid custom split echoes amounts that sum to the total", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 10_000_000 }), {
          minLength: 2,
          maxLength: 6,
        }),
        (parts) => {
          const total = sum(parts);
          const values = parts.map((p) => minorToInputString(p, 2));
          const r = computeSplit("custom", total, values, 2);
          expect(r.error).toBeNull();
          expect(r.shares).toEqual(parts);
          expect(sum(r.shares!)).toBe(total);
        },
      ),
      RUN,
    );
  });

  it("a percentage split summing to 100% reconciles to the total", () => {
    // Build basis points that sum to exactly 10000, then render as percentages.
    fc.assert(
      fc.property(
        minorAmount,
        fc.array(fc.integer({ min: 1, max: 100 }), {
          minLength: 2,
          maxLength: 6,
        }),
        (total, raw) => {
          const bps = allocateByWeights(10000, raw); // sums to 10000
          const values = bps.map((b) => (b / 100).toFixed(2));
          const r = computeSplit("percentage", total, values, 2);
          expect(r.error).toBeNull();
          expect(sum(r.shares!)).toBe(total);
        },
      ),
      RUN,
    );
  });
});

describe("convertMinor — invariants", () => {
  const rate = fc
    .integer({ min: 1, max: 100_000_000 }) // scaled by 1e6 => 0.000001 .. 100
    .map((scaled) => (scaled / 1_000_000).toFixed(6));

  it("zero converts to zero at any rate", () => {
    fc.assert(
      fc.property(rate, (r) => {
        expect(convertMinor(0, r)).toBe(0);
      }),
      RUN,
    );
  });

  it("negation is symmetric", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        rate,
        (minor, r) => {
          const pos = convertMinor(minor, r);
          const neg = convertMinor(-minor, r);
          if (pos === null) return; // out of safe range — not this test's concern
          expect(neg).toBe(-pos);
        },
      ),
      RUN,
    );
  });

  it("an integer rate with matching decimals multiplies exactly", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 1, max: 1000 }),
        (minor, k) => {
          // rate = k.000000, same decimals both sides => exact minor * k.
          expect(convertMinor(minor, String(k), 2, 2)).toBe(minor * k);
        },
      ),
      RUN,
    );
  });

  it("is monotonic non-decreasing in the amount for a fixed rate", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 1_000_000_000 }),
        rate,
        (a, b, r) => {
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          const cLo = convertMinor(lo, r);
          const cHi = convertMinor(hi, r);
          if (cLo === null || cHi === null) return;
          expect(cHi).toBeGreaterThanOrEqual(cLo);
        },
      ),
      RUN,
    );
  });
});

describe("parseAmountToMinor <-> minorToInputString round-trip", () => {
  it("every non-negative amount survives a round-trip at 2 decimals", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000_000 }), (minor) => {
        expect(parseAmountToMinor(minorToInputString(minor, 2), 2)).toBe(minor);
      }),
      RUN,
    );
  });

  it("round-trips at 0 decimals (JPY/IDR-style currencies)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000_000 }), (minor) => {
        expect(parseAmountToMinor(minorToInputString(minor, 0), 0)).toBe(minor);
      }),
      RUN,
    );
  });
});

describe("computeBalance — conservation over random trips", () => {
  const PEOPLE = ["a", "b"] as const;

  // An expense in base currency, split into two shares that sum to the amount.
  const baseExpense = fc
    .record({
      id: fc.uuid(),
      amountMinor: fc.integer({ min: 1, max: 1_000_000_000 }),
      firstShareFraction: fc.integer({ min: 0, max: 100 }),
      paidByFirst: fc.boolean(),
    })
    .map(({ id, amountMinor, firstShareFraction, paidByFirst }): BalanceExpense => {
      const first = Math.floor((amountMinor * firstShareFraction) / 100);
      return {
        id,
        currency: "USD",
        amountMinor,
        convertedAmountMinor: null,
        paidBy: paidByFirst ? "a" : "b",
        splits: [
          { personId: "a", shareMinor: first },
          { personId: "b", shareMinor: amountMinor - first },
        ],
      };
    });

  // A foreign expense: the stored converted amount is the source of truth.
  const foreignExpense = fc
    .record({
      id: fc.uuid(),
      amountMinor: fc.integer({ min: 1, max: 1_000_000_000 }),
      convertedAmountMinor: fc.integer({ min: 1, max: 1_000_000_000 }),
      firstShareFraction: fc.integer({ min: 0, max: 100 }),
      paidByFirst: fc.boolean(),
    })
    .map((r): BalanceExpense => {
      const first = Math.floor((r.amountMinor * r.firstShareFraction) / 100);
      return {
        id: r.id,
        currency: "EUR",
        amountMinor: r.amountMinor,
        convertedAmountMinor: r.convertedAmountMinor,
        paidBy: r.paidByFirst ? "a" : "b",
        splits: [
          { personId: "a", shareMinor: first },
          { personId: "b", shareMinor: r.amountMinor - first },
        ],
      };
    });

  const settlement = fc
    .record({
      id: fc.uuid(),
      amountMinor: fc.integer({ min: 1, max: 1_000_000_000 }),
      fromFirst: fc.boolean(),
    })
    .map(({ id, amountMinor, fromFirst }): BalanceSettlement => ({
      id,
      amountMinor,
      currency: "USD",
      fromPerson: fromFirst ? "a" : "b",
      toPerson: fromFirst ? "b" : "a",
    }));

  it("the two nets always cancel to zero", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(baseExpense, foreignExpense), { maxLength: 15 }),
        fc.array(settlement, { maxLength: 8 }),
        (expenses, settlements) => {
          const r = computeBalance([...PEOPLE], expenses, settlements, "USD");
          const nets = PEOPLE.map((p) => r.perPerson[p].netMinor);
          expect(nets[0] + nets[1]).toBe(0);
        },
      ),
      RUN,
    );
  });

  it("total spent equals the sum of every expense's base total", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(baseExpense, foreignExpense), { maxLength: 15 }),
        (expenses) => {
          const r = computeBalance([...PEOPLE], expenses, [], "USD");
          const expected = expenses.reduce(
            (acc, e) => acc + (e.convertedAmountMinor ?? e.amountMinor),
            0,
          );
          expect(r.totalSpentMinor).toBe(expected);
          expect(r.expenseCount).toBe(expenses.length);
        },
      ),
      RUN,
    );
  });

  it("the settle amount is non-negative and zero exactly when settled", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(baseExpense, foreignExpense), { maxLength: 15 }),
        fc.array(settlement, { maxLength: 8 }),
        (expenses, settlements) => {
          const r = computeBalance([...PEOPLE], expenses, settlements, "USD");
          expect(r.amountMinor).toBeGreaterThanOrEqual(0);
          expect(r.settled).toBe(r.amountMinor === 0);
        },
      ),
      RUN,
    );
  });

  it("everyone's owed shares sum to the total spent", () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(baseExpense, foreignExpense), { maxLength: 15 }),
        (expenses) => {
          const r = computeBalance([...PEOPLE], expenses, [], "USD");
          const owed = PEOPLE.reduce(
            (acc, p) => acc + r.perPerson[p].owedMinor,
            0,
          );
          expect(owed).toBe(r.totalSpentMinor);
        },
      ),
      RUN,
    );
  });
});
