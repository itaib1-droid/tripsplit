/**
 * Currency registry — the ONE place to add a currency.
 *
 * Every code here has a live ECB rate via Frankfurter (see lib/fx.ts), so any
 * of them auto-converts to the trip's base currency. `decimals` is the
 * practical minor-unit count (0 for whole-unit currencies like JPY / IDR /
 * KRW), and all money math honours it.
 *
 * The matching rows live in supabase/migrations/0010_currencies.sql. Adding a
 * currency means: a line here plus a row there.
 */
export type Currency = {
  code: string;
  symbol: string;
  name: string;
  /** Minor units per major unit, as a power of ten (0 for whole-unit money). */
  decimals: number;
};

const CURRENCY_DATA = {
  ILS: { symbol: '₪', name: 'Israeli new shekel', decimals: 2 },
  USD: { symbol: '$', name: 'US dollar', decimals: 2 },
  EUR: { symbol: '€', name: 'Euro', decimals: 2 },
  GBP: { symbol: '£', name: 'British pound', decimals: 2 },
  IDR: { symbol: 'Rp', name: 'Indonesian rupiah', decimals: 0 },
  AUD: { symbol: 'A$', name: 'Australian dollar', decimals: 2 },
  BRL: { symbol: 'R$', name: 'Brazilian real', decimals: 2 },
  CAD: { symbol: 'C$', name: 'Canadian dollar', decimals: 2 },
  CHF: { symbol: 'Fr', name: 'Swiss franc', decimals: 2 },
  CNY: { symbol: 'CN¥', name: 'Chinese yuan', decimals: 2 },
  CZK: { symbol: 'Kč', name: 'Czech koruna', decimals: 2 },
  DKK: { symbol: 'kr', name: 'Danish krone', decimals: 2 },
  HKD: { symbol: 'HK$', name: 'Hong Kong dollar', decimals: 2 },
  HUF: { symbol: 'Ft', name: 'Hungarian forint', decimals: 0 },
  INR: { symbol: '₹', name: 'Indian rupee', decimals: 2 },
  ISK: { symbol: 'kr', name: 'Icelandic krona', decimals: 0 },
  JPY: { symbol: '¥', name: 'Japanese yen', decimals: 0 },
  KRW: { symbol: '₩', name: 'South Korean won', decimals: 0 },
  MXN: { symbol: 'Mex$', name: 'Mexican peso', decimals: 2 },
  MYR: { symbol: 'RM', name: 'Malaysian ringgit', decimals: 2 },
  NOK: { symbol: 'kr', name: 'Norwegian krone', decimals: 2 },
  NZD: { symbol: 'NZ$', name: 'New Zealand dollar', decimals: 2 },
  PHP: { symbol: '₱', name: 'Philippine peso', decimals: 2 },
  PLN: { symbol: 'zł', name: 'Polish zloty', decimals: 2 },
  RON: { symbol: 'lei', name: 'Romanian leu', decimals: 2 },
  SEK: { symbol: 'kr', name: 'Swedish krona', decimals: 2 },
  SGD: { symbol: 'S$', name: 'Singapore dollar', decimals: 2 },
  THB: { symbol: '฿', name: 'Thai baht', decimals: 2 },
  TRY: { symbol: '₺', name: 'Turkish lira', decimals: 2 },
  ZAR: { symbol: 'R', name: 'South African rand', decimals: 2 },
} as const;

export type CurrencyCode = keyof typeof CURRENCY_DATA;

export const CURRENCIES: Record<CurrencyCode, Currency> = Object.fromEntries(
  Object.entries(CURRENCY_DATA).map(([code, v]) => [code, { code, ...v }]),
) as Record<CurrencyCode, Currency>;

/** Display order: shekel and common travel currencies first, then the rest. */
export const CURRENCY_CODES = Object.keys(CURRENCY_DATA) as CurrencyCode[];

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCIES, value);
}

export function getCurrency(code: string): Currency {
  if (!isCurrencyCode(code)) {
    throw new Error(`Unknown currency: ${code}`);
  }
  return CURRENCIES[code];
}
