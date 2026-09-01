/**
 * Currency registry — the ONE place to add a currency.
 * Adding EUR here plus a row in the `currencies` table is the whole job.
 */
export type CurrencyCode = "ILS" | "USD";

export type Currency = {
  code: CurrencyCode;
  symbol: string;
  name: string;
  /** Number of minor units per major unit, as a power of 10. */
  decimals: number;
};

export const CURRENCIES: Record<CurrencyCode, Currency> = {
  ILS: { code: "ILS", symbol: "₪", name: "Israeli new shekel", decimals: 2 },
  USD: { code: "USD", symbol: "$", name: "US dollar", decimals: 2 },
};

export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return value in CURRENCIES;
}

export function getCurrency(code: string): Currency {
  if (!isCurrencyCode(code)) {
    throw new Error(`Unknown currency: ${code}`);
  }
  return CURRENCIES[code];
}
