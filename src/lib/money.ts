/**
 * Money utilities. Every amount in this app is an integer number of minor
 * units (agorot / cents). No float ever touches a monetary value.
 *
 * Conversions between currencies use BigInt internally so that a large amount
 * multiplied by a 6-decimal rate can never lose precision.
 */
import { getCurrency, type CurrencyCode } from "./currencies";

/** Rates are held to 6 decimal places internally. */
const RATE_DECIMALS = 6;
const RATE_SCALE = 10n ** BigInt(RATE_DECIMALS);

export function assertMinor(value: number, label = "amount"): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer of minor units, got ${value}`);
  }
  return value;
}

/**
 * Parse user input ("12.34", "1,234.5", "12") into minor units.
 * Returns null for anything that is not a clean, non-negative amount with at
 * most `decimals` decimal places — callers surface that as a validation error
 * rather than silently rounding the user's money.
 */
export function parseAmountToMinor(
  input: string,
  decimals = 2,
): number | null {
  const cleaned = input.trim().replace(/,/g, "");
  if (cleaned === "" || cleaned === ".") return null;
  if (!/^\d*(\.\d*)?$/.test(cleaned)) return null;

  const [whole = "", frac = ""] = cleaned.split(".");
  if (frac.length > decimals) return null;

  const digits = (whole === "" ? "0" : whole) + frac.padEnd(decimals, "0");
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** Minor units -> a plain editable string ("1234" -> "12.34"). */
export function minorToInputString(minor: number, decimals = 2): string {
  assertMinor(minor);
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const divisor = 10 ** decimals;
  const whole = Math.floor(abs / divisor);
  const frac = abs % divisor;
  const body =
    decimals > 0
      ? `${whole}.${String(frac).padStart(decimals, "0")}`
      : String(whole);
  return negative ? `-${body}` : body;
}

type FormatOptions = {
  /** Include the currency symbol (default true). */
  showSymbol?: boolean;
  /** Always show a leading + or - (default false). */
  signed?: boolean;
};

/** Minor units -> display string ("$1,234.56"). */
export function formatMinor(
  minor: number,
  code: CurrencyCode | string,
  options: FormatOptions = {},
): string {
  assertMinor(minor);
  const { showSymbol = true, signed = false } = options;
  const { symbol, decimals } = getCurrency(code);

  const negative = minor < 0;
  const abs = Math.abs(minor);
  const divisor = 10 ** decimals;
  const whole = Math.floor(abs / divisor);
  const frac = abs % divisor;

  const wholeStr = whole.toLocaleString("en-US");
  const body =
    decimals > 0
      ? `${wholeStr}.${String(frac).padStart(decimals, "0")}`
      : wholeStr;

  const sign = negative ? "-" : signed ? "+" : "";
  return showSymbol ? `${sign}${symbol}${body}` : `${sign}${body}`;
}

/**
 * Parse an exchange rate into a scaled BigInt, or null if malformed.
 * Accepts a string or a number (PostgREST may hand back either for numeric).
 */
export function rateToScaled(rate: string | number): bigint | null {
  const s = String(rate).trim();
  if (s === "" || s === "." || !/^\d*(\.\d*)?$/.test(s)) return null;

  const [whole = "", frac = ""] = s.split(".");
  if (whole === "" && frac === "") return null;

  const scaledFrac = frac.slice(0, RATE_DECIMALS).padEnd(RATE_DECIMALS, "0");
  const value = BigInt((whole === "" ? "0" : whole) + scaledFrac);
  return value > 0n ? value : null;
}

export function isValidRate(rate: string | number): boolean {
  return rateToScaled(rate) !== null;
}

/**
 * Convert an amount in one currency's minor units to another's, using a
 * manually entered rate. Half-up rounding on the exact BigInt product.
 */
export function convertMinor(
  minor: number,
  rate: string | number,
  sourceDecimals = 2,
  targetDecimals = 2,
): number | null {
  assertMinor(minor);
  const scaled = rateToScaled(rate);
  if (scaled === null) return null;

  const negative = minor < 0;

  // converted_target_minor
  //   = source_minor / 10^sourceDecimals   (source major)
  //     * rate                             (target major per source major)
  //     * 10^targetDecimals                (back to target minor)
  // Fold the rate's own 10^6 scaling in, and do it all on BigInt so a
  // 0-decimal currency (IDR/JPY) converting into a 2-decimal one — where the
  // naive minor*rate is off by 100x — comes out exact.
  const delta = targetDecimals - sourceDecimals;

  let numerator = BigInt(Math.abs(minor)) * scaled;
  let denominator = RATE_SCALE; // 10^6 from the rate
  if (delta >= 0) {
    numerator *= 10n ** BigInt(delta);
  } else {
    denominator *= 10n ** BigInt(-delta);
  }

  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;

  const result = Number(rounded);
  if (!Number.isSafeInteger(result)) return null;
  return negative ? -result : result;
}

export function sumMinor(values: number[]): number {
  return values.reduce((total, value) => total + assertMinor(value), 0);
}
