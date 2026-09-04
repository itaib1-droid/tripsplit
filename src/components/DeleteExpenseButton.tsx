"use client";

import { useState } from "react";
import { deleteExpense } from "@/app/expenses/actions";

/**
 * Two-step delete. Deleting an expense changes the balance and cannot be
 * undone, so it should not be one stray tap away.
 */
export default function DeleteExpenseButton({
  tripId,
  expenseId,
  description,
}: {
  tripId: string;
  expenseId: string;
  description: string;
}) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        className="w-full rounded-lg border border-white/20 px-6 py-3 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
      >
        Delete expense
      </button>
    );
  }

  return (
    <form action={deleteExpense} className="liquid-glass rounded-xl p-4">
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="expense_id" value={expenseId} />
      <p className="mb-3 text-sm">
        Delete <span className="font-medium">{description}</span>? The balance
        will recalculate without it. This cannot be undone.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setArmed(false)}
          className="flex-1 rounded-lg border border-white/20 px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
        >
          Keep it
        </button>
        <button
          type="submit"
          className="flex-1 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-gray-100"
        >
          Yes, delete
        </button>
      </div>
    </form>
  );
}
