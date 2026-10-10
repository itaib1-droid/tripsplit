/**
 * Builds the exact RPC payload the server actions build, but on the client, so
 * a write can be queued while offline and replayed verbatim on reconnect.
 *
 * It mirrors buildExpensePayload / addSettlement: same money maths (integer
 * minor units, largest-remainder split), same arg names. Two differences,
 * both deliberate:
 *   - FX uses the CACHED rate (decision #1); the amount shown offline is the
 *     amount saved, flagged rate_approximate.
 *   - The client_token is baked into the args here, at enqueue time, and reused
 *     on every replay (decision #2) so a retry can't duplicate.
 */
import { convertMinor, parseAmountToMinor } from "./money";
import { computeSplit, type SplitMethod } from "./split";
import { getCurrency } from "./currencies";
import type { QueuedWrite } from "./offline-queue";
import type { CachedRate } from "./fx-cache";

export type BuildResult = { write: QueuedWrite } | { error: string };

export type ExpenseWriteInput = {
  tripId: string;
  baseCurrency: string;
  members: { id: string }[];
  description: string;
  category: string;
  currency: string;
  paidBy: string;
  method: SplitMethod;
  date: string;
  note: string;
  amount: string;
  /** Per-member input strings, keyed by member id (custom/percentage). */
  splitValues: Record<string, string>;
  clientToken: string;
  /** The cached rate for a foreign-currency expense; null if none is cached. */
  cachedRate: CachedRate | null;
};

export function buildExpenseWrite(input: ExpenseWriteInput): BuildResult {
  const decimals = getCurrency(input.currency).decimals;
  const amountMinor = parseAmountToMinor(input.amount, decimals);
  if (amountMinor === null || amountMinor <= 0) {
    return { error: "Enter an amount greater than zero." };
  }

  const values = input.members.map((m) => input.splitValues[m.id] ?? "");
  const split = computeSplit(input.method, amountMinor, values, decimals);
  if (!split.shares) return { error: split.error ?? "That split does not add up." };

  let exchangeRate: string | null = null;
  let convertedAmountMinor: number | null = null;
  let rateApproximate = false;

  if (input.currency !== input.baseCurrency) {
    if (!input.cachedRate) {
      return {
        error: `No saved rate for ${input.currency}. Connect once to fetch it, then you can add it offline.`,
      };
    }
    const converted = convertMinor(
      amountMinor,
      input.cachedRate.rate,
      decimals,
      getCurrency(input.baseCurrency).decimals,
    );
    if (converted === null) return { error: "That exchange rate is not usable." };
    exchangeRate = input.cachedRate.rate;
    convertedAmountMinor = converted;
    rateApproximate = true; // offline / cached
  }

  const shares = split.shares;
  const write: QueuedWrite = {
    clientToken: input.clientToken,
    kind: "expense",
    rpc: "add_expense",
    tripId: input.tripId,
    description: input.description,
    enqueuedAt: Date.now(),
    attempts: 0,
    status: "pending",
    args: {
      p_trip_id: input.tripId,
      p_description: input.description,
      p_category: input.category,
      p_amount_minor: amountMinor,
      p_currency: input.currency,
      p_paid_by: input.paidBy,
      p_split_method: input.method,
      p_splits: input.members.map((m, i) => ({
        person_id: m.id,
        share_minor: shares[i],
      })),
      p_date: input.date,
      p_note: input.note.trim() || null,
      p_exchange_rate: exchangeRate,
      p_converted_amount_minor: convertedAmountMinor,
      p_rate_approximate: rateApproximate,
      p_client_token: input.clientToken,
    },
  };
  return { write };
}

export type SettlementWriteInput = {
  tripId: string;
  baseCurrency: string;
  fromPerson: string;
  toPerson: string;
  method: string;
  date: string;
  amount: string;
  clientToken: string;
};

export function buildSettlementWrite(input: SettlementWriteInput): BuildResult {
  if (input.fromPerson === input.toPerson) {
    return { error: "A settlement needs two different people." };
  }
  // Settlements are always in the trip's base currency, so no FX involved.
  const decimals = getCurrency(input.baseCurrency).decimals;
  const amountMinor = parseAmountToMinor(input.amount, decimals);
  if (amountMinor === null || amountMinor <= 0) {
    return { error: "Enter an amount greater than zero." };
  }

  const write: QueuedWrite = {
    clientToken: input.clientToken,
    kind: "settlement",
    rpc: "add_settlement",
    tripId: input.tripId,
    description: "Settlement",
    enqueuedAt: Date.now(),
    attempts: 0,
    status: "pending",
    args: {
      p_trip_id: input.tripId,
      p_from_person: input.fromPerson,
      p_to_person: input.toPerson,
      p_amount_minor: amountMinor,
      p_method: input.method,
      p_date: input.date,
      p_client_token: input.clientToken,
    },
  };
  return { write };
}
