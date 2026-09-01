import { createClient } from "@/lib/supabase/server";
import {
  computeBalance,
  type BalanceExpense,
  type BalanceResult,
  type BalanceSettlement,
} from "@/lib/balance";
import type {
  ActivityRow,
  ExpenseWithSplits,
  SettlementRow,
} from "@/lib/supabase/types";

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
