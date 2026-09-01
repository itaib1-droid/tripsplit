import ExpenseForm from "@/components/ExpenseForm";
import { addExpense } from "@/app/expenses/actions";
import { requireTripContext } from "@/lib/auth";
import { DEFAULT_CATEGORY } from "@/lib/categories";
import { DEFAULT_SPLIT_METHOD } from "@/lib/split";
import { todayISO } from "@/lib/dates";

export default async function NewExpensePage() {
  const { trip, people, me } = await requireTripContext();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Add expense
      </h1>

      <ExpenseForm
        people={people}
        baseCurrency={trip.base_currency}
        defaults={{
          currency: trip.base_currency,
          category: DEFAULT_CATEGORY,
          splitMethod: DEFAULT_SPLIT_METHOD,
          paidBy: me.id,
          date: todayISO(),
          exchangeRate: "",
        }}
        action={addExpense}
        submitLabel="Add expense"
        onCancelHref="/home"
      />
    </div>
  );
}
