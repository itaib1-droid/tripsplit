"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ExpenseRow from "./ExpenseRow";
import { GlassCard, inputClass } from "./ui";
import { CATEGORIES, CATEGORY_IDS, categoryLabel } from "@/lib/categories";
import { CURRENCIES, CURRENCY_CODES } from "@/lib/currencies";
import { formatMinor } from "@/lib/money";
import type { CurrencyCode } from "@/lib/currencies";
import type { ExpenseWithSplits, PersonRow } from "@/lib/supabase/types";

/**
 * Instant search + filtering over the trip's expenses, entirely client-side.
 * A two-person trip has at most a few dozen expenses, so filtering in the
 * browser is immediate and needs no round-trip — typing narrows the list as
 * you go, and applying a filter closes the panel.
 */
export default function ExpensesBrowser({
  expenses,
  people,
  baseCurrency,
  tripId,
}: {
  expenses: ExpenseWithSplits[];
  people: PersonRow[];
  baseCurrency: CurrencyCode;
  tripId: string;
}) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [person, setPerson] = useState("");
  const [currency, setCurrency] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);

  const activeCount = [category, person, currency, from, to].filter(Boolean).length;

  const baseTotal = (e: ExpenseWithSplits) =>
    e.currency === baseCurrency
      ? e.amount_minor
      : (e.converted_amount_minor ?? 0);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return expenses.filter((e) => {
      if (needle) {
        const hay = `${e.description} ${e.note ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      if (category && e.category !== category) return false;
      if (person && e.paid_by !== person) return false;
      if (currency && e.currency !== currency) return false;
      if (from && e.date < from) return false;
      if (to && e.date > to) return false;
      return true;
    });
  }, [expenses, q, category, person, currency, from, to]);

  const shownTotal = filtered.reduce((sum, e) => sum + baseTotal(e), 0);
  const isFiltered = q.trim() !== "" || activeCount > 0;

  const activeLabels: string[] = [];
  if (q.trim()) activeLabels.push(`“${q.trim()}”`);
  if (category) activeLabels.push(categoryLabel(category));
  if (person) activeLabels.push(people.find((p) => p.id === person)?.name ?? "person");
  if (currency) activeLabels.push(currency);
  if (from && to) activeLabels.push(`${from} to ${to}`);
  else if (from) activeLabels.push(`from ${from}`);
  else if (to) activeLabels.push(`until ${to}`);

  function clearAll() {
    setQ("");
    setCategory("");
    setPerson("");
    setCurrency("");
    setFrom("");
    setTo("");
    setPanelOpen(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
          Expenses
        </h1>
        <span className="text-xs text-gray-500">
          {filtered.length} · {formatMinor(shownTotal, baseCurrency)}
        </span>
      </div>

      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search descriptions and notes"
        aria-label="Search expenses"
        className={inputClass}
      />

      <div className="liquid-glass rounded-xl p-3">
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          className="flex w-full items-center justify-between text-sm text-gray-300"
          aria-expanded={panelOpen}
        >
          <span>Filters{activeCount > 0 ? ` (${activeCount})` : ""}</span>
          <span className="text-gray-500">{panelOpen ? "Hide" : "Show"}</span>
        </button>

        {panelOpen ? (
          <>
            <div className="grid grid-cols-2 gap-3 pt-3">
              <label className="block">
                <span className="mb-1 block text-xs text-gray-500">Category</span>
                <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="" className="bg-black">Any</option>
                  {CATEGORY_IDS.map((id) => (
                    <option key={id} value={id} className="bg-black">{CATEGORIES[id].label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs text-gray-500">Paid by</span>
                <select className={inputClass} value={person} onChange={(e) => setPerson(e.target.value)}>
                  <option value="" className="bg-black">Anyone</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id} className="bg-black">{p.name}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs text-gray-500">Currency</span>
                <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  <option value="" className="bg-black">Any</option>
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
                <input className={inputClass} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs text-gray-500">To</span>
                <input className={inputClass} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>

            <div className="flex gap-2 pt-3">
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="flex-1 rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-gray-100"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="flex-1 rounded-lg border border-white/20 px-4 py-2 text-center text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
              >
                Clear
              </button>
            </div>
          </>
        ) : null}
      </div>

      {isFiltered && filtered.length > 0 ? (
        <div className="liquid-glass rounded-xl p-4">
          <p className="text-xs text-gray-300">
            Filtered total{activeLabels.length > 0 ? ` · ${activeLabels.join(" · ")}` : ""}
          </p>
          <p className="mt-1 text-2xl tabular-nums" style={{ letterSpacing: "-0.04em" }}>
            {formatMinor(shownTotal, baseCurrency)}
          </p>
          <p className="mt-0.5 text-xs text-gray-500">
            {filtered.length} {filtered.length === 1 ? "expense" : "expenses"}, converted to {baseCurrency}
          </p>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <GlassCard>
          <p className="text-sm text-gray-300">
            {isFiltered
              ? "Nothing matches those filters."
              : "No expenses yet. Tap + to add the first one."}
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-2">
          {filtered.map((expense) => (
            <ExpenseRow
              key={expense.id}
              expense={expense}
              people={people}
              baseCurrency={baseCurrency}
              tripId={tripId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
