import AddExpenseOverlay from "@/components/AddExpenseOverlay";
import ExpensesBrowser from "@/components/ExpensesBrowser";
import { requireTrip } from "@/lib/auth";
import { EXPENSE_SELECT, getExpenseDefaults } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import type { ExpenseWithSplits } from "@/lib/supabase/types";

export default async function ExpensesPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { trip, members, me } = await requireTrip(tripId);

  const supabase = await createClient();
  const [{ data }, defaults] = await Promise.all([
    supabase
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("trip_id", trip.id)
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    getExpenseDefaults(trip.id, me.id, trip.base_currency),
  ]);

  const expenses = (data ?? []) as ExpenseWithSplits[];

  return (
    <>
      <ExpensesBrowser
        expenses={expenses}
        people={members}
        baseCurrency={trip.base_currency}
        tripId={trip.id}
      />
      <AddExpenseOverlay
        tripId={trip.id}
        people={members}
        baseCurrency={trip.base_currency}
        defaults={defaults}
      />
    </>
  );
}
