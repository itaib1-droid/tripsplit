import AddExpenseButton from "@/components/AddExpenseButton";
import ExpensesBrowser from "@/components/ExpensesBrowser";
import { requireTripContext } from "@/lib/auth";
import { EXPENSE_SELECT } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import type { ExpenseWithSplits } from "@/lib/supabase/types";

export default async function ExpensesPage() {
  const { trip, people } = await requireTripContext();

  // Load the whole trip's expenses once; search and filtering happen instantly
  // in the browser (ExpensesBrowser). A two-person trip is small enough that
  // this is faster and smoother than a round-trip per keystroke.
  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("trip_id", trip.id)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });

  const expenses = (data ?? []) as ExpenseWithSplits[];

  return (
    <>
      <ExpensesBrowser
        expenses={expenses}
        people={people}
        baseCurrency={trip.base_currency}
      />
      <AddExpenseButton />
    </>
  );
}
