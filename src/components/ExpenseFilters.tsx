import Link from "next/link";
import { CATEGORIES, CATEGORY_IDS } from "@/lib/categories";
import { CURRENCIES, CURRENCY_CODES } from "@/lib/currencies";
import type { PersonRow } from "@/lib/supabase/types";
import { inputClass } from "./ui";

export type ExpenseFilterValues = {
  q: string;
  category: string;
  person: string;
  currency: string;
  from: string;
  to: string;
};

/**
 * Plain GET form: filters live in the URL, so a filtered view is shareable and
 * survives a refresh, and the screen works with no client JavaScript.
 */
export default function ExpenseFilters({
  people,
  values,
  activeCount,
}: {
  people: PersonRow[];
  values: ExpenseFilterValues;
  activeCount: number;
}) {
  return (
    <form method="get" className="space-y-3">
      <input
        className={inputClass}
        type="search"
        name="q"
        defaultValue={values.q}
        placeholder="Search descriptions and notes"
        aria-label="Search expenses"
      />

      <details open={activeCount > 0} className="liquid-glass rounded-xl p-3">
        <summary className="cursor-pointer text-sm text-gray-300">
          Filters{activeCount > 0 ? ` (${activeCount})` : ""}
        </summary>

        <div className="grid grid-cols-2 gap-3 pt-3">
          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">Category</span>
            <select
              className={inputClass}
              name="category"
              defaultValue={values.category}
            >
              <option value="" className="bg-black">
                Any
              </option>
              {CATEGORY_IDS.map((id) => (
                <option key={id} value={id} className="bg-black">
                  {CATEGORIES[id].label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">Paid by</span>
            <select className={inputClass} name="person" defaultValue={values.person}>
              <option value="" className="bg-black">
                Anyone
              </option>
              {people.map((p) => (
                <option key={p.id} value={p.id} className="bg-black">
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">Currency</span>
            <select
              className={inputClass}
              name="currency"
              defaultValue={values.currency}
            >
              <option value="" className="bg-black">
                Any
              </option>
              {CURRENCY_CODES.map((code) => (
                <option key={code} value={code} className="bg-black">
                  {CURRENCIES[code].symbol} {code}
                </option>
              ))}
            </select>
          </label>

          <div />

          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">From</span>
            <input className={inputClass} type="date" name="from" defaultValue={values.from} />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">To</span>
            <input className={inputClass} type="date" name="to" defaultValue={values.to} />
          </label>
        </div>

        <div className="flex gap-2 pt-3">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-gray-100"
          >
            Apply
          </button>
          <Link
            href="/expenses"
            className="flex-1 rounded-lg border border-white/20 px-4 py-2 text-center text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
          >
            Clear
          </Link>
        </div>
      </details>
    </form>
  );
}
