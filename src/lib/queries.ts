import { createClient } from "@/lib/supabase/server";
import {
  computeBalance,
  type BalanceExpense,
  type BalanceResult,
  type BalanceSettlement,
} from "@/lib/balance";
import type {
  ActivityRow,
  ExpenseRow,
  ExpenseWithSplits,
  SettlementRow,
  TripRow,
} from "@/lib/supabase/types";
import { DEFAULT_CATEGORY, type CategoryId } from "@/lib/categories";
import type { CurrencyCode } from "@/lib/currencies";
import { DEFAULT_SPLIT_METHOD, type SplitMethod } from "@/lib/split";
import { todayISO } from "@/lib/dates";

export const EXPENSE_SELECT = "*, expense_splits(*)";

export function toBalanceExpense(row: ExpenseWithSplits): BalanceExpense {
  return {
    id: row.id,
    currency: row.currency,
    amountMinor: row.amount_minor,
    convertedAmountMinor: row.converted_amount_minor,
    paidBy: row.paid_by,
    splits: row.expense_splits.map((s) => ({
      personId: s.person_id,
      shareMinor: s.share_minor,
    })),
  };
}

export function toBalanceSettlement(row: SettlementRow): BalanceSettlement {
  return {
    id: row.id,
    fromPerson: row.from_person,
    toPerson: row.to_person,
    amountMinor: row.amount_minor,
    currency: row.currency,
  };
}

export type TripData = {
  expenses: ExpenseWithSplits[];
  settlements: SettlementRow[];
  balance: BalanceResult;
};

/**
 * Loads everything the balance depends on and derives it fresh.
 *
 * This is the whole of MVP item 4: there is no stored balance to update, so an
 * add, edit, delete or settle simply changes rows and the next read recomputes
 * from scratch. A stale or inconsistent balance is not representable.
 */
export async function loadTripData(
  tripId: string,
  peopleIds: string[],
  baseCurrency: string,
  options: { expenseLimit?: number } = {},
): Promise<TripData> {
  const supabase = await createClient();

  const expenseQuery = supabase
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("trip_id", tripId)
    .is("deleted_at", null)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });

  const [{ data: expenses }, { data: settlements }] = await Promise.all([
    options.expenseLimit ? expenseQuery.limit(options.expenseLimit) : expenseQuery,
    supabase
      .from("settlements")
      .select("*")
      .eq("trip_id", tripId)
      .order("date", { ascending: false }),
  ]);

  const expenseRows = (expenses ?? []) as ExpenseWithSplits[];
  const settlementRows = (settlements ?? []) as SettlementRow[];

  return {
    expenses: expenseRows,
    settlements: settlementRows,
    balance: computeBalance(
      peopleIds,
      expenseRows.map(toBalanceExpense),
      settlementRows.map(toBalanceSettlement),
      baseCurrency,
    ),
  };
}

/**
 * The balance must always reflect EVERY expense, so when a screen only shows a
 * few recent rows we still load them all for the computation.
 */
export async function loadBalance(
  tripId: string,
  peopleIds: string[],
  baseCurrency: string,
): Promise<TripData> {
  return loadTripData(tripId, peopleIds, baseCurrency);
}

export async function loadActivity(
  tripId: string,
  limit = 30,
): Promise<ActivityRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("activity_log")
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as ActivityRow[];
}

export type ExpenseDefaults = {
  currency: CurrencyCode;
  category: CategoryId;
  splitMethod: SplitMethod;
  paidBy: string;
  date: string;
  exchangeRate: string;
  /**
   * Most recent manually entered rate per currency, so switching currency in
   * the form refills the rate instead of making you retype it. Automatic rate
   * lookup is Phase 2; remembering what you last typed is not.
   */
  lastRates: Partial<Record<CurrencyCode, string>>;
};

const DEFAULTS_SAMPLE = 20;

function mostCommon<T extends string>(values: T[], fallback: T): T {
  if (values.length === 0) return fallback;
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);

  let best = fallback;
  let bestCount = 0;
  // values[] is newest-first, so ties resolve to the most recently used.
  for (const value of values) {
    const count = counts.get(value) ?? 0;
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/**
 * MVP item 8. Defaults come from the trip's own recent expenses rather than
 * this device's storage, so "the couple's usual" holds wherever either of them
 * logs in. The payer still defaults to whoever is holding the phone.
 */
export async function getExpenseDefaults(
  tripId: string,
  meId: string,
  baseCurrency: CurrencyCode,
): Promise<ExpenseDefaults> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select("*")
    .eq("trip_id", tripId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(DEFAULTS_SAMPLE);

  const recent = (data ?? []) as ExpenseRow[];

  const currency = recent[0]?.currency ?? baseCurrency;
  const category = recent[0]?.category ?? DEFAULT_CATEGORY;
  const splitMethod = mostCommon(
    recent.map((e) => e.split_method),
    DEFAULT_SPLIT_METHOD,
  );

  // Newest-first, so the first rate seen for a currency is the latest one.
  const lastRates: Partial<Record<CurrencyCode, string>> = {};
  for (const e of recent) {
    if (e.currency !== baseCurrency && e.exchange_rate !== null && !lastRates[e.currency]) {
      lastRates[e.currency] = e.exchange_rate.toString();
    }
  }

  return {
    currency,
    category,
    splitMethod,
    paidBy: meId,
    date: todayISO(),
    exchangeRate: currency === baseCurrency ? "" : (lastRates[currency] ?? ""),
    lastRates,
  };
}

export type TripSummary = {
  trip: TripRow;
  balance: BalanceResult;
};

/**
 * Every trip in the partnership with a balance snapshot for the Trip List.
 * Loads all trips, their expenses+splits and their settlements in three
 * queries total (not per trip), then derives each trip's balance in memory —
 * strictly grouped by trip_id, so no trip's numbers touch another's.
 */
export async function loadPartnershipTrips(
  partnershipId: string,
  memberIds: string[],
): Promise<TripSummary[]> {
  const supabase = await createClient();

  const { data: trips } = await supabase
    .from("trips")
    .select("*")
    .eq("partnership_id", partnershipId)
    .order("created_at", { ascending: false });

  const tripRows = (trips ?? []) as TripRow[];
  if (tripRows.length === 0) return [];

  const tripIds = tripRows.map((t) => t.id);

  const [{ data: expenses }, { data: settlements }] = await Promise.all([
    supabase.from("expenses").select(EXPENSE_SELECT).in("trip_id", tripIds).is("deleted_at", null),
    supabase.from("settlements").select("*").in("trip_id", tripIds),
  ]);

  const expenseRows = (expenses ?? []) as ExpenseWithSplits[];
  const settlementRows = (settlements ?? []) as SettlementRow[];

  return tripRows.map((trip) => {
    const tripExpenses = expenseRows.filter((e) => e.trip_id === trip.id);
    const tripSettlements = settlementRows.filter((s) => s.trip_id === trip.id);
    return {
      trip,
      balance: computeBalance(
        memberIds,
        tripExpenses.map(toBalanceExpense),
        tripSettlements.map(toBalanceSettlement),
        trip.base_currency,
      ),
    };
  });
}
