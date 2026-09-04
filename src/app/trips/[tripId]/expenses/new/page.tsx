import ExpenseForm from "@/components/ExpenseForm";
import { addExpense } from "@/app/expenses/actions";
import { requireTrip } from "@/lib/auth";
import { getExpenseDefaults } from "@/lib/queries";

export default async function NewExpensePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { trip, members, me } = await requireTrip(tripId);

  const defaults = await getExpenseDefaults(trip.id, me.id, trip.base_currency);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Add expense
      </h1>

      <ExpenseForm
        tripId={trip.id}
        people={members}
        baseCurrency={trip.base_currency}
        defaults={defaults}
        action={addExpense}
        submitLabel="Add expense"
        onCancelHref={`/trips/${trip.id}/home`}
      />
    </div>
  );
}
