import AddExpenseButton from "@/components/AddExpenseButton";
import { requireTripContext } from "@/lib/auth";

export default async function ExpensesPage() {
  await requireTripContext();
  return (
    <div className="space-y-4">
      <div className="text-sm text-gray-300">Expenses</div>
      <AddExpenseButton />
    </div>
  );
}
