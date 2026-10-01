"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteExpense } from "@/app/expenses/actions";

/**
 * Two-step delete. Deleting an expense changes the balance and cannot be undone,
 * so it is not one stray tap away. After deleting we navigate away client-side
 * (replace, so Back does not return to the deleted expense) rather than letting
 * the server redirect re-render this now-missing page.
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
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function onConfirm() {
    startTransition(async () => {
      await deleteExpense(expenseId);
      // Navigate only — do NOT refresh(): refreshing here races the navigation
      // and can re-render this edit page, whose expense is now soft-deleted and
      // filtered out, producing a 404. Home is dynamic and refetches on its own.
      router.replace(`/trips/${tripId}/home?undo=${expenseId}`);
    });
  }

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
    <div className="liquid-glass rounded-xl p-4">
      <p className="mb-3 text-sm">
        Delete <span className="font-medium">{description}</span>? The balance
        will recalculate without it. This cannot be undone.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setArmed(false)}
          disabled={pending}
          className="flex-1 rounded-lg border border-white/20 px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black disabled:opacity-40"
        >
          Keep it
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className="flex-1 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-gray-100 disabled:opacity-40"
        >
          {pending ? "Deleting…" : "Yes, delete"}
        </button>
      </div>
    </div>
  );
}
