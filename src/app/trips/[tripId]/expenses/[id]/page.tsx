import { notFound } from "next/navigation";
import DeleteExpenseButton from "@/components/DeleteExpenseButton";
import ExpenseForm from "@/components/ExpenseForm";
import { updateExpense } from "@/app/expenses/actions";
import { requireTrip } from "@/lib/auth";
import { minorToInputString } from "@/lib/money";
import { splitInputsFromShares } from "@/lib/split";
import { getCurrency } from "@/lib/currencies";
import { createClient } from "@/lib/supabase/server";
import { EXPENSE_SELECT, getExpenseDefaults } from "@/lib/queries";
import type { ExpenseWithSplits } from "@/lib/supabase/types";

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{ tripId: string; id: string }>;
}) {
  const { tripId, id } = await params;
  const { trip, members, me } = await requireTrip(tripId);
  const people = members;

  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("id", id)
    .eq("trip_id", trip.id)
    .is("deleted_at", null)
    .maybeSingle();

  const expense = data as ExpenseWithSplits | null;
  if (!expense) notFound();

  // Only for lastRates, so switching currency here refills the rate too.
  const { lastRates } = await getExpenseDefaults(trip.id, me.id, trip.base_currency);

  const decimals = getCurrency(expense.currency).decimals;

  // Reconstruct the per-person inputs in the stored method's own terms
  // (percentages as percentages, not money), and coerce a legacy "shares"
  // expense to custom amounts since shares can no longer be chosen.
  const orderedSplits = people.map(
    (person) =>
      expense.expense_splits.find((s) => s.person_id === person.id)?.share_minor ?? 0,
  );
  const reconstructed = splitInputsFromShares(
    expense.split_method,
    orderedSplits,
    (minor) => minorToInputString(minor, decimals),
  );
  const splitValues = Object.fromEntries(
    people.map((person, i) => [person.id, reconstructed.values[i]]),
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Edit expense
      </h1>

      <ExpenseForm
        tripId={trip.id}
        people={people}
        baseCurrency={trip.base_currency}
        defaults={{
          currency: expense.currency,
          category: expense.category,
          splitMethod: reconstructed.method,
          paidBy: expense.paid_by,
          date: expense.date,
          exchangeRate: expense.exchange_rate?.toString() ?? "",
          lastRates,
        }}
        initial={{
          id: expense.id,
          description: expense.description,
          amount: minorToInputString(expense.amount_minor, decimals),
          note: expense.note ?? "",
          currency: expense.currency,
          category: expense.category,
          splitMethod: reconstructed.method,
          paidBy: expense.paid_by,
          date: expense.date,
          exchangeRate: expense.exchange_rate?.toString() ?? "",
          splitValues,
        }}
        action={updateExpense}
        submitLabel="Save changes"
        onCancelHref={`/trips/${trip.id}/expenses`}
      />

      <DeleteExpenseButton
        tripId={trip.id}
        expenseId={expense.id}
        description={expense.description}
      />
    </div>
  );
}
