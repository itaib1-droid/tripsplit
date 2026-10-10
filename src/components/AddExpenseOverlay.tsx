"use client";

import { useState } from "react";
import { addExpense } from "@/app/expenses/actions";
import type { CurrencyCode } from "@/lib/currencies";
import type { PersonRow } from "@/lib/supabase/types";
import ExpenseForm, { type ExpenseFormDefaults } from "./ExpenseForm";

/**
 * The "+" button and the add-expense form as a client-side overlay, so adding
 * an expense needs no navigation. That is what makes it work on a warm page
 * after the connection drops — the form is already here; submitting just
 * enqueues. (Cold start / refresh offline still shows offline.html: we don't
 * cache pages, because a stale balance is worse than none. See DECISIONS.md.)
 */
export default function AddExpenseOverlay({
  tripId,
  people,
  baseCurrency,
  defaults,
}: {
  tripId: string;
  people: PersonRow[];
  baseCurrency: CurrencyCode;
  defaults: ExpenseFormDefaults;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Add expense"
        className="fixed bottom-24 right-[max(1rem,calc(50%-13rem))] z-50 flex h-14 w-14 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Add expense"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/10 bg-black px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-5"
          >
            <h1
              className="mb-4 text-2xl font-normal"
              style={{ letterSpacing: "-0.04em" }}
            >
              Add expense
            </h1>
            <ExpenseForm
              tripId={tripId}
              people={people}
              baseCurrency={baseCurrency}
              defaults={defaults}
              action={addExpense}
              submitLabel="Add expense"
              onClose={() => setOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
