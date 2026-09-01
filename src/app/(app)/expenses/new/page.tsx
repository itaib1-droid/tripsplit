import ExpenseForm from "@/components/ExpenseForm";
import { addExpense } from "@/app/expenses/actions";
import { requireTripContext } from "@/lib/auth";
import { getExpenseDefaults } from "@/lib/queries";

export default async function NewExpensePage() {
  const { trip, people, me } = await requireTripContext();

  // Last-used currency and category, the couple's usual split method, the
  // payer defaulted to whoever is signed in, and today's date.
  const defaults = await getExpenseDefaults(trip.id, me.id, trip.base_currency);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Add expense
      </h1>

      <ExpenseForm
        people={people}
        baseCurrency={trip.base_currency}
        defaults={defaults}
        action={addExpense}
        submitLabel="Add expense"
        onCancelHref="/home"
      />
    </div>
  );
}
