import { requireTripContext } from "@/lib/auth";

export default async function ExpensesPage() {
  await requireTripContext();
  return <div className="text-sm text-gray-300">Expenses</div>;
}
