import { describe, expect, it } from "vitest";
import {
  convertMinor,
  formatMinor,
  minorToInputString,
  parseAmountToMinor,
  rateToScaled,
  sumMinor,
} from "./money";

describe("parseAmountToMinor", () => {
  it("parses plain and decimal input", () => {
    expect(parseAmountToMinor("12")).toBe(1200);
    expect(parseAmountToMinor("12.3")).toBe(1230);
    expect(parseAmountToMinor("12.34")).toBe(1234);
    expect(parseAmountToMinor("0.05")).toBe(5);
    expect(parseAmountToMinor(".5")).toBe(50);
    expect(parseAmountToMinor("1,234.56")).toBe(123456);
  });

  it("is exact where floats are not", () => {
    // 0.1 + 0.2 style drift must be impossible.
    expect(parseAmountToMinor("8.29")).toBe(829);
    expect(parseAmountToMinor("1.005")).toBeNull(); // too many decimals, not silently rounded
    expect(parseAmountToMinor("19.99")).toBe(1999);
    expect(sumMinor([829, 1999, 5])).toBe(2833);
  });

  it("rejects junk rather than guessing", () => {
    expect(parseAmountToMinor("")).toBeNull();
    expect(parseAmountToMinor(".")).toBeNull();
    expect(parseAmountToMinor("abc")).toBeNull();
    expect(parseAmountToMinor("-5")).toBeNull();
    expect(parseAmountToMinor("1e3")).toBeNull();
    expect(parseAmountToMinor("12.345")).toBeNull();
  });
});

describe("formatMinor / minorToInputString", () => {
  it("formats with symbol and thousands separators", () => {
    expect(formatMinor(12700, "USD")).toBe("$127.00");
    expect(formatMinor(123456, "ILS")).toBe("₪1,234.56");
    expect(formatMinor(0, "USD")).toBe("$0.00");
    expect(formatMinor(-500, "USD")).toBe("-$5.00");
    expect(formatMinor(500, "USD", { signed: true })).toBe("+$5.00");
    expect(formatMinor(500, "USD", { showSymbol: false })).toBe("5.00");
  });

  it("round-trips through the input string form", () => {
    for (const minor of [0, 5, 99, 100, 1234, 100000]) {
      expect(parseAmountToMinor(minorToInputString(minor))).toBe(minor);
    }
  });
});

describe("rateToScaled", () => {
  it("scales to six decimals", () => {
    expect(rateToScaled("3.7")).toBe(3_700_000n);
    expect(rateToScaled(3.7)).toBe(3_700_000n);
    expect(rateToScaled("1")).toBe(1_000_000n);
    expect(rateToScaled("0.000001")).toBe(1n);
  });

  it("rejects non-positive or malformed rates", () => {
    expect(rateToScaled("0")).toBeNull();
    expect(rateToScaled("")).toBeNull();
    expect(rateToScaled("-2")).toBeNull();
    expect(rateToScaled("abc")).toBeNull();
  });
});

describe("convertMinor", () => {
  it("converts with half-up rounding", () => {
    // $80.00 at 3.7 ILS/USD = ₪296.00
    expect(convertMinor(8000, "3.7")).toBe(29600);
    // $19.99 at 3.65 = 72.9635 -> 7296 agorot (half-up on the exact product)
    expect(convertMinor(1999, "3.65")).toBe(7296);
    expect(convertMinor(1, "0.5")).toBe(1); // 0.5 rounds up
    expect(convertMinor(1, "0.4")).toBe(0);
    expect(convertMinor(0, "3.7")).toBe(0);
  });

  it("stays exact on large amounts where float multiplication would drift", () => {
    // 1,000,000.01 units at rate 1.1 — exact answer is 110000001.1 -> 110000001
    expect(convertMinor(100000001, "1.1")).toBe(110000001);
  });

  it("returns null for an unusable rate", () => {
    expect(convertMinor(1000, "0")).toBeNull();
    expect(convertMinor(1000, "nope")).toBeNull();
  });
});
