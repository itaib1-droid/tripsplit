import AddExpenseButton from "@/components/AddExpenseButton";
import ExpensesBrowser from "@/components/ExpensesBrowser";
import { requireTrip } from "@/lib/auth";
import { EXPENSE_SELECT } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import type { ExpenseWithSplits } from "@/lib/supabase/types";

export default async function ExpensesPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { trip, members } = await requireTrip(tripId);

  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("trip_id", trip.id)
    .is("deleted_at", null)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });

  const expenses = (data ?? []) as ExpenseWithSplits[];

  return (
    <>
      <ExpensesBrowser
        expenses={expenses}
        people={members}
        baseCurrency={trip.base_currency}
        tripId={trip.id}
      />
      <AddExpenseButton tripId={trip.id} />
    </>
  );
}
