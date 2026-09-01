import { notFound } from "next/navigation";
import ExpenseForm from "@/components/ExpenseForm";
import { deleteExpense, updateExpense } from "@/app/expenses/actions";
import { requireTripContext } from "@/lib/auth";
import { minorToInputString } from "@/lib/money";
import { getCurrency } from "@/lib/currencies";
import { createClient } from "@/lib/supabase/server";
import { EXPENSE_SELECT, getExpenseDefaults } from "@/lib/queries";
import type { ExpenseWithSplits } from "@/lib/supabase/types";

export default async function EditExpensePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { trip, people, me } = await requireTripContext();

  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("id", id)
    .maybeSingle();

  const expense = data as ExpenseWithSplits | null;
  if (!expense) notFound();

  // Only for lastRates, so switching currency here refills the rate too.
  const { lastRates } = await getExpenseDefaults(trip.id, me.id, trip.base_currency);

  const decimals = getCurrency(expense.currency).decimals;
  const splitValues = Object.fromEntries(
    expense.expense_splits.map((s) => [
      s.person_id,
      minorToInputString(s.share_minor, decimals),
    ]),
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Edit expense
      </h1>

      <ExpenseForm
        people={people}
        baseCurrency={trip.base_currency}
        defaults={{
          currency: expense.currency,
          category: expense.category,
          splitMethod: expense.split_method,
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
          splitMethod: expense.split_method,
          paidBy: expense.paid_by,
          date: expense.date,
          exchangeRate: expense.exchange_rate?.toString() ?? "",
          splitValues,
        }}
        action={updateExpense}
        submitLabel="Save changes"
        onCancelHref="/expenses"
      />

      <form action={deleteExpense}>
        <input type="hidden" name="expense_id" value={expense.id} />
        <button
          type="submit"
          className="w-full rounded-lg border border-white/20 px-6 py-3 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
        >
          Delete expense
        </button>
      </form>
    </div>
  );
}
