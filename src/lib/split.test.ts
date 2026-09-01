import { describe, expect, it } from "vitest";
import { allocateByWeights, allocateEqually, computeSplit } from "./split";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("allocateEqually", () => {
  it("splits evenly when it divides", () => {
    expect(allocateEqually(1000, 2)).toEqual([500, 500]);
  });

  it("gives the odd minor unit to the first person, deterministically", () => {
    expect(allocateEqually(1001, 2)).toEqual([501, 500]);
    expect(allocateEqually(1001, 2)).toEqual([501, 500]);
    expect(sum(allocateEqually(1001, 2))).toBe(1001);
  });

  it("handles zero", () => {
    expect(allocateEqually(0, 2)).toEqual([0, 0]);
  });
});

describe("allocateByWeights", () => {
  it("never loses or invents a minor unit", () => {
    const cases: [number, number[]][] = [
      [10000, [1, 1]],
      [10001, [1, 1]],
      [9999, [3333, 6667]],
      [100, [1, 2]],
      [1, [1, 1]],
      [7, [2, 1]],
      [12345, [7, 3]],
    ];
    for (const [total, weights] of cases) {
      expect(sum(allocateByWeights(total, weights))).toBe(total);
    }
  });

  it("splits 2:1 the way a human would", () => {
    expect(allocateByWeights(300, [2, 1])).toEqual([200, 100]);
    expect(allocateByWeights(100, [2, 1])).toEqual([67, 33]);
  });

  it("falls back to an equal split when all weights are zero", () => {
    expect(allocateByWeights(101, [0, 0])).toEqual([51, 50]);
  });

  it("is exact on amounts large enough to break float math", () => {
    const total = 900_719_925_474; // near the safe-integer ceiling
    const parts = allocateByWeights(total, [999_983, 1_000_003]);
    expect(sum(parts)).toBe(total);
  });

  it("rejects negative input rather than producing nonsense", () => {
    expect(() => allocateByWeights(-100, [1, 1])).toThrow();
    expect(() => allocateByWeights(100, [1, -1])).toThrow();
  });
});

describe("computeSplit", () => {
  it("equal is the default happy path", () => {
    const r = computeSplit("equal", 8005, ["", ""]);
    expect(r.error).toBeNull();
    expect(r.shares).toEqual([4003, 4002]);
  });

  it("custom requires the amounts to add to the total", () => {
    expect(computeSplit("custom", 10000, ["60.00", "40.00"]).shares).toEqual([
      6000, 4000,
    ]);

    const short = computeSplit("custom", 10000, ["60.00", "30.00"]);
    expect(short.shares).toBeNull();
    expect(short.error).toBe("10.00 left to assign");

    const over = computeSplit("custom", 10000, ["60.00", "50.00"]);
    expect(over.shares).toBeNull();
    expect(over.error).toBe("10.00 over the total");

    expect(computeSplit("custom", 10000, ["60.00", ""]).error).toBe(
      "Enter an amount for each person",
    );
  });

  it("percentage must total 100 and stays exact at thirds", () => {
    const r = computeSplit("percentage", 10000, ["33.33", "66.67"]);
    expect(r.error).toBeNull();
    expect(sum(r.shares!)).toBe(10000);
    expect(r.shares).toEqual([3333, 6667]);

    const bad = computeSplit("percentage", 10000, ["30", "60"]);
    expect(bad.shares).toBeNull();
    expect(bad.error).toBe("Percentages add up to 90%, not 100%");
  });

  it("shares must be whole numbers with at least one non-zero", () => {
    const r = computeSplit("shares", 900, ["2", "1"]);
    expect(r.shares).toEqual([600, 300]);

    expect(computeSplit("shares", 900, ["2.5", "1"]).error).toBe(
      "Shares must be whole numbers",
    );
    expect(computeSplit("shares", 900, ["0", "0"]).error).toBe(
      "Give at least one person a share",
    );
  });

  it("refuses to split before there is an amount", () => {
    expect(computeSplit("equal", -1, ["", ""]).error).toBe("Enter an amount first");
  });
});
