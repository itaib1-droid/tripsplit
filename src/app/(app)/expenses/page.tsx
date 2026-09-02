import AddExpenseButton from "@/components/AddExpenseButton";
import ExpenseFilters, {
  type ExpenseFilterValues,
} from "@/components/ExpenseFilters";
import ExpenseRow from "@/components/ExpenseRow";
import { GlassCard } from "@/components/ui";
import { requireTripContext } from "@/lib/auth";
import { categoryLabel, isCategoryId } from "@/lib/categories";
import { isCurrencyCode } from "@/lib/currencies";
import { formatMinor } from "@/lib/money";
import { EXPENSE_SELECT, toBalanceExpense } from "@/lib/queries";
import { expenseBaseTotal } from "@/lib/balance";
import { createClient } from "@/lib/supabase/server";
import type { ExpenseWithSplits } from "@/lib/supabase/types";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** PostgREST `or=` uses commas and parens as syntax — keep them out of input. */
function sanitiseSearch(term: string): string {
  return term.replace(/[,()*\\%]/g, " ").trim().slice(0, 60);
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { trip, people } = await requireTripContext();
  const params = await searchParams;

  const read = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };

  const rawCategory = read("category");
  const rawCurrency = read("currency");
  const rawPerson = read("person");
  const rawFrom = read("from");
  const rawTo = read("to");

  // Anything unrecognised is dropped rather than passed to the query.
  const category = isCategoryId(rawCategory) ? rawCategory : null;
  const currency = isCurrencyCode(rawCurrency) ? rawCurrency : null;
  const person = people.some((p) => p.id === rawPerson) ? rawPerson : null;
  const from = ISO_DATE.test(rawFrom) ? rawFrom : null;
  const to = ISO_DATE.test(rawTo) ? rawTo : null;

  const values: ExpenseFilterValues = {
    q: read("q"),
    category: category ?? "",
    person: person ?? "",
    currency: currency ?? "",
    from: from ?? "",
    to: to ?? "",
  };

  const activeCount = [category, person, currency, from, to].filter(Boolean).length;

  const supabase = await createClient();
  let query = supabase
    .from("expenses")
    .select(EXPENSE_SELECT)
    .eq("trip_id", trip.id)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });

  const search = sanitiseSearch(values.q);
  if (search) {
    query = query.or(`description.ilike.%${search}%,note.ilike.%${search}%`);
  }
  if (category) query = query.eq("category", category);
  if (person) query = query.eq("paid_by", person);
  if (currency) query = query.eq("currency", currency);
  if (from) query = query.gte("date", from);
  if (to) query = query.lte("date", to);

  const { data } = await query;
  const expenses = (data ?? []) as ExpenseWithSplits[];

  // Total of what is shown, in base currency — not the trip balance.
  const shownTotal = expenses.reduce(
    (sum, e) => sum + expenseBaseTotal(toBalanceExpense(e), trip.base_currency),
    0,
  );

  const isFiltered = Boolean(search) || activeCount > 0;

  const activeLabels: string[] = [];
  if (search) activeLabels.push(`“${search}”`);
  if (category) activeLabels.push(categoryLabel(category));
  if (person) activeLabels.push(people.find((p) => p.id === person)?.name ?? "person");
  if (currency) activeLabels.push(currency);
  if (from && to) activeLabels.push(`${from} to ${to}`);
  else if (from) activeLabels.push(`from ${from}`);
  else if (to) activeLabels.push(`until ${to}`);

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
          Expenses
        </h1>
        <span className="text-xs text-gray-500">
          {expenses.length} · {formatMinor(shownTotal, trip.base_currency)}
        </span>
      </div>

      <ExpenseFilters people={people} values={values} activeCount={activeCount} />

      {isFiltered && expenses.length > 0 ? (
        <div className="liquid-glass rounded-xl p-4">
          <p className="text-xs text-gray-300">
            Filtered total{activeLabels.length > 0 ? ` · ${activeLabels.join(" · ")}` : ""}
          </p>
          <p className="mt-1 text-2xl tabular-nums" style={{ letterSpacing: "-0.04em" }}>
            {formatMinor(shownTotal, trip.base_currency)}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}, converted to{" "}
            {trip.base_currency}
          </p>
        </div>
      ) : null}

      {expenses.length === 0 ? (
        <GlassCard>
          <p className="text-sm text-gray-300">
            {isFiltered
              ? "Nothing matches those filters."
              : "No expenses yet. Tap + to add the first one."}
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-2">
          {expenses.map((expense) => (
            <ExpenseRow
              key={expense.id}
              expense={expense}
              people={people}
              baseCurrency={trip.base_currency}
            />
          ))}
        </div>
      )}

      <AddExpenseButton />
    </div>
  );
}
