import Link from "next/link";
import CategoryIcon from "./CategoryIcon";
import { formatMinor } from "@/lib/money";
import { describeSplit } from "@/lib/split";
import { formatDate } from "@/lib/dates";
import type { ExpenseWithSplits, PersonRow } from "@/lib/supabase/types";

/**
 * One expense row — category icon, description, amount + currency, who paid,
 * split method and date (Section 5). Tapping it opens the edit screen.
 */
export default function ExpenseRow({
  expense,
  people,
  baseCurrency,
  tripId,
}: {
  expense: ExpenseWithSplits;
  people: PersonRow[];
  baseCurrency: string;
  tripId: string;
}) {
  const payer = people.find((p) => p.id === expense.paid_by);
  const isForeign = expense.currency !== baseCurrency;

  return (
    <Link
      href={`/trips/${tripId}/expenses/${expense.id}`}
      className="liquid-glass block rounded-xl p-3 transition-colors hover:bg-white/5"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 text-gray-300">
          <CategoryIcon category={expense.category} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate font-medium">{expense.description}</span>
            <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
              {formatMinor(expense.amount_minor, expense.currency)}
              {/* Affordance: without it the row does not read as tappable, and
                  edit/delete are effectively hidden. */}
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-gray-500"
                aria-hidden
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </span>
          </div>

          <div className="mt-1 flex items-baseline justify-between gap-3 text-xs text-gray-300">
            <span className="truncate">
              <span style={{ color: payer?.color }}>
                {payer?.name ?? "Someone"}
              </span>{" "}
              paid · {describeSplit(expense.split_method)}
            </span>
            <span className="shrink-0 text-gray-500">
              {formatDate(expense.date)}
            </span>
          </div>

          {isForeign && expense.converted_amount_minor !== null ? (
            <p className="mt-1 text-xs text-gray-500">
              {formatMinor(expense.converted_amount_minor, baseCurrency)} at{" "}
              {expense.exchange_rate}
              {expense.rate_approximate ? (
                <span className="ml-1 rounded border border-white/20 px-1 py-0.5 text-[10px] uppercase tracking-wide text-gray-400">
                  approx
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>
    </Link>
  );
}
