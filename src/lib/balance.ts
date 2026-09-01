/**
 * Balance engine. Pure — no React, no Supabase, no I/O.
 *
 * The balance is ALWAYS derived from expenses + splits + settlements. Nothing
 * here is cached or stored, so an edit or delete can never leave a stale
 * number behind: callers just recompute from the current rows.
 *
 * Cross-currency handling (the decision that keeps this exact):
 * an expense's splits are stored in the EXPENSE's currency, but the balance is
 * stated in the trip's BASE currency. Rather than converting each person's
 * share independently — which rounds twice and can drift a minor unit away
 * from the expense total — we take the expense's stored
 * `converted_amount_minor` as the truth and allocate it across people in
 * proportion to their stored shares, using largest-remainder. The converted
 * shares therefore sum to the converted total exactly, always.
 */
import { assertMinor } from "./money";
import { allocateByWeights } from "./split";

export type PersonId = string;

export type BalanceExpense = {
  id: string;
  currency: string;
  amountMinor: number;
  /** Required whenever `currency` differs from the trip's base currency. */
  convertedAmountMinor: number | null;
  paidBy: PersonId;
  splits: { personId: PersonId; shareMinor: number }[];
};

export type BalanceSettlement = {
  id: string;
  fromPerson: PersonId;
  toPerson: PersonId;
  amountMinor: number;
  /** MVP: settlements are always recorded in the trip's base currency. */
  currency: string;
};

export type PersonBalance = {
  personId: PersonId;
  /** Total this person paid out, in base currency minor units. */
  paidMinor: number;
  /** Total this person is responsible for, in base currency minor units. */
  owedMinor: number;
  /** paid - owed, adjusted for settlements. Positive means they are owed. */
  netMinor: number;
};

export type BalanceResult = {
  perPerson: Record<PersonId, PersonBalance>;
  totalSpentMinor: number;
  expenseCount: number;
  /** True when nobody owes anybody. */
  settled: boolean;
  /** Who owes — null when settled. */
  debtorId: PersonId | null;
  /** Who is owed — null when settled. */
  creditorId: PersonId | null;
  /** Always non-negative; 0 when settled. */
  amountMinor: number;
};

/** The expense total expressed in the trip's base currency. */
export function expenseBaseTotal(
  expense: BalanceExpense,
  baseCurrency: string,
): number {
  if (expense.currency === baseCurrency) {
    return assertMinor(expense.amountMinor, "amountMinor");
  }
  if (expense.convertedAmountMinor === null) {
    throw new Error(
      `Expense ${expense.id} is in ${expense.currency} but has no converted amount`,
    );
  }
  return assertMinor(expense.convertedAmountMinor, "convertedAmountMinor");
}

/**
 * Each person's share of one expense, in base currency minor units.
 * Returned index-aligned with `expense.splits`.
 */
export function expenseBaseShares(
  expense: BalanceExpense,
  baseCurrency: string,
): number[] {
  const total = expenseBaseTotal(expense, baseCurrency);
  const weights = expense.splits.map((s) =>
    assertMinor(s.shareMinor, "shareMinor"),
  );
  return allocateByWeights(total, weights);
}

export function computeBalance(
  peopleIds: PersonId[],
  expenses: BalanceExpense[],
  settlements: BalanceSettlement[],
  baseCurrency: string,
): BalanceResult {
  const perPerson: Record<PersonId, PersonBalance> = {};
  for (const id of peopleIds) {
    perPerson[id] = { personId: id, paidMinor: 0, owedMinor: 0, netMinor: 0 };
  }

  const ensure = (id: PersonId): PersonBalance => {
    const entry = perPerson[id];
    if (!entry) throw new Error(`Unknown person on this trip: ${id}`);
    return entry;
  };

  let totalSpentMinor = 0;

  for (const expense of expenses) {
    const total = expenseBaseTotal(expense, baseCurrency);
    totalSpentMinor += total;

    ensure(expense.paidBy).paidMinor += total;

    const shares = expenseBaseShares(expense, baseCurrency);
    expense.splits.forEach((split, index) => {
      ensure(split.personId).owedMinor += shares[index];
    });
  }

  for (const settlement of settlements) {
    if (settlement.currency !== baseCurrency) {
      throw new Error(
        `Settlement ${settlement.id} is in ${settlement.currency}; ` +
          `settlements must be in the trip's base currency (${baseCurrency})`,
      );
    }
    const amount = assertMinor(settlement.amountMinor, "settlement amount");
    // Paying someone reduces what you owe, and what they are owed.
    ensure(settlement.fromPerson).netMinor += amount;
    ensure(settlement.toPerson).netMinor -= amount;
  }

  for (const id of peopleIds) {
    const p = perPerson[id];
    p.netMinor += p.paidMinor - p.owedMinor;
  }

  // With two people the nets are mirror images; pick the positive one.
  let creditorId: PersonId | null = null;
  let debtorId: PersonId | null = null;
  let amountMinor = 0;

  for (const id of peopleIds) {
    const net = perPerson[id].netMinor;
    if (net > amountMinor) {
      amountMinor = net;
      creditorId = id;
    }
  }
  if (creditorId !== null) {
    debtorId = peopleIds.find((id) => id !== creditorId) ?? null;
  }

  const settled = amountMinor === 0 || debtorId === null;

  return {
    perPerson,
    totalSpentMinor,
    expenseCount: expenses.length,
    settled,
    debtorId: settled ? null : debtorId,
    creditorId: settled ? null : creditorId,
    amountMinor: settled ? 0 : amountMinor,
  };
}

/**
 * The one-line statement shown as the largest element on Home.
 * `names` maps person id -> display name.
 */
export function describeBalance(
  result: BalanceResult,
  names: Record<PersonId, string>,
  formatAmount: (minor: number) => string,
): string {
  if (result.settled || !result.debtorId || !result.creditorId) {
    return "You're all settled up 🎉";
  }
  const debtor = names[result.debtorId] ?? "Someone";
  const creditor = names[result.creditorId] ?? "someone";
  return `${debtor} owes ${creditor}\n${formatAmount(result.amountMinor)}`;
}
