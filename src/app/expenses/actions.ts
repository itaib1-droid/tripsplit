"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireTrip } from "@/lib/auth";
import { getCurrency } from "@/lib/currencies";
import { convertMinor, isValidRate, parseAmountToMinor } from "@/lib/money";
import { computeSplit } from "@/lib/split";
import {
  expenseInputSchema,
  parseForm,
  settlementInputSchema,
} from "@/lib/validation";
import { fetchLiveRate } from "@/lib/fx";
import { getExpenseDefaults } from "@/lib/queries";
import { reportError } from "@/lib/observe";

export type ExpenseFormState = { error?: string };

/**
 * Parses the raw form values into minor units on the SERVER using the same
 * pure modules the client previews with. The client's arithmetic is never
 * trusted — and the database re-checks that the splits sum to the expense.
 */
async function buildExpensePayload(formData: FormData) {
  // First gate: shape validation (Zod). Business rules (membership) and the
  // money/split maths stay below, with the DB as the final backstop.
  const parsed = parseForm(expenseInputSchema, formData);
  if (!parsed.success) return { error: parsed.error } as const;
  const {
    trip_id: tripId,
    description,
    category,
    currency,
    paid_by: paidBy,
    split_method: method,
    date,
  } = parsed.data;
  const note = (parsed.data.note ?? "").trim();
  const rateRaw = (parsed.data.exchange_rate ?? "").trim();

  const context = await requireTrip(tripId);
  const { trip, members: people } = context;

  if (!people.some((p) => p.id === paidBy)) {
    return { error: "Whoever paid must be on this trip." } as const;
  }

  const decimals = getCurrency(currency).decimals;
  const amountMinor = parseAmountToMinor(parsed.data.amount, decimals);
  if (amountMinor === null || amountMinor <= 0) {
    return { error: "Enter an amount greater than zero." } as const;
  }
  const values = people.map((p) => String(formData.get(`split_${p.id}`) ?? ""));
  const split = computeSplit(method, amountMinor, values, decimals);
  if (!split.shares) {
    return { error: split.error ?? "That split does not add up." } as const;
  }

  // Cross-currency. The rate is resolved here, at save time, in this order:
  //   1. an explicit override the user typed  (exact)
  //   2. the current live rate from the FX API (exact)
  //   3. the last rate used for this currency on this trip (approximate)
  // Only when all three are unavailable do we ask the user to enter one. The
  // converted amount is computed once, here, and stored; it is never silently
  // recomputed later.
  let exchangeRate: string | null = null;
  let convertedAmountMinor: number | null = null;
  let rateApproximate = false;

  if (currency !== trip.base_currency) {
    let resolvedRate: string | null = null;

    if (rateRaw !== "") {
      // The user typed something — respect it, but it must be valid.
      if (!isValidRate(rateRaw)) {
        return { error: "That exchange rate is not usable." } as const;
      }
      resolvedRate = rateRaw;
    } else {
      const live = await fetchLiveRate(currency, trip.base_currency);
      if (live) {
        resolvedRate = live.rate;
      } else {
        // Live lookup failed: fall back to the last rate used for this
        // currency on this trip, flagged approximate.
        const { lastRates } = await getExpenseDefaults(
          trip.id,
          context.me.id,
          trip.base_currency,
        );
        const fallback = lastRates[currency];
        if (fallback && isValidRate(fallback)) {
          resolvedRate = fallback;
          rateApproximate = true;
        }
      }
    }

    if (!resolvedRate) {
      return {
        error:
          `Couldn't fetch a rate for ${currency} to ${trip.base_currency}. ` +
          `Enter one manually to continue.`,
      } as const;
    }

    const converted = convertMinor(
      amountMinor,
      resolvedRate,
      decimals,
      getCurrency(trip.base_currency).decimals,
    );
    if (converted === null) {
      return { error: "That exchange rate is not usable." } as const;
    }
    exchangeRate = resolvedRate;
    convertedAmountMinor = converted;
  }

  return {
    context,
    payload: {
      p_trip_id: trip.id,
      p_description: description,
      p_category: category,
      p_amount_minor: amountMinor,
      p_currency: currency,
      p_paid_by: paidBy,
      p_split_method: method,
      p_splits: people.map((p, index) => ({
        person_id: p.id,
        share_minor: split.shares![index],
      })),
      p_date: date,
      p_note: note || null,
      p_exchange_rate: exchangeRate,
      p_converted_amount_minor: convertedAmountMinor,
      p_rate_approximate: rateApproximate,
    },
  } as const;
}

function readableError(error: { message: string } | null): string {
  if (!error) return "Something went wrong.";
  return error.message.replace(/^.*?(?:ERROR|error):\s*/, "").trim() || error.message;
}

export async function addExpense(
  _prev: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const result = await buildExpensePayload(formData);
  if ("error" in result) return { error: result.error };

  const clientToken = String(formData.get("client_token") ?? "") || null;

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_expense", {
    ...result.payload,
    p_client_token: clientToken,
  });
  if (error) {
    reportError("add_expense_failed", error, { tripId: result.context.trip.id });
    return { error: readableError(error) };
  }

  revalidatePath("/", "layout");
  redirect(`/trips/${result.context.trip.id}/home`);
}

export async function updateExpense(
  _prev: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const expenseId = String(formData.get("expense_id") ?? "");
  if (!expenseId) return { error: "That expense no longer exists." };

  const result = await buildExpensePayload(formData);
  if ("error" in result) return { error: result.error };

  const { p_trip_id: _tripId, ...rest } = result.payload;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_expense", {
    p_expense_id: expenseId,
    ...rest,
  });
  if (error) {
    reportError("update_expense_failed", error, { expenseId });
    return { error: readableError(error) };
  }

  revalidatePath("/", "layout");
  redirect(`/trips/${result.context.trip.id}/expenses`);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  if (!expenseId) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_expense", { p_expense_id: expenseId });
  if (error) reportError("delete_expense_failed", error, { expenseId });

  // Revalidate but do NOT redirect from here: the caller navigates client-side.
  // Redirecting from the server re-renders the edit page we are still on, whose
  // expense is now gone (notFound -> 404) before the redirect can land.
  revalidatePath("/", "layout");
}

export type SettlementFormState = { error?: string };

export async function addSettlement(
  _prev: SettlementFormState,
  formData: FormData,
): Promise<SettlementFormState> {
  const parsed = parseForm(settlementInputSchema, formData);
  if (!parsed.success) return { error: parsed.error };
  const {
    trip_id: tripId,
    from_person: from,
    to_person: to,
    method,
    date,
  } = parsed.data;

  const { trip, members: people } = await requireTrip(tripId);

  if (!people.some((p) => p.id === from) || !people.some((p) => p.id === to)) {
    return { error: "Both people must be on this trip." };
  }
  if (from === to) return { error: "A settlement needs two different people." };

  // Settlements are always in the trip's base currency (MVP decision), so the
  // balance never needs a second exchange rate to stay exact.
  const decimals = getCurrency(trip.base_currency).decimals;
  const amountMinor = parseAmountToMinor(parsed.data.amount, decimals);
  if (amountMinor === null || amountMinor <= 0) {
    return { error: "Enter an amount greater than zero." };
  }

  const clientToken = parsed.data.client_token ?? null;

  const supabase = await createClient();
  const { error } = await supabase.rpc("add_settlement", {
    p_trip_id: trip.id,
    p_from_person: from,
    p_to_person: to,
    p_amount_minor: amountMinor,
    p_method: method,
    p_date: date,
    p_client_token: clientToken,
  });
  if (error) {
    reportError("add_settlement_failed", error, { tripId: trip.id });
    return { error: readableError(error) };
  }

  revalidatePath("/", "layout");
  redirect(`/trips/${trip.id}/home`);
}

export async function restoreExpense(expenseId: string): Promise<void> {
  if (!expenseId) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_expense", { p_expense_id: expenseId });
  if (error) reportError("restore_expense_failed", error, { expenseId });
  revalidatePath("/", "layout");
}
