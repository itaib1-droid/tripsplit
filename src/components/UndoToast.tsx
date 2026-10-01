"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { restoreExpense } from "@/app/expenses/actions";

/**
 * Shown on Home right after an expense is deleted (via ?undo=<id>). Offers a
 * few seconds to restore it, then clears itself. Restores are a soft-delete
 * reversal — the row was never gone.
 */
export default function UndoToast({
  tripId,
  expenseId,
}: {
  tripId: string;
  expenseId: string;
}) {
  const [visible, setVisible] = useState(true);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // Auto-dismiss and strip the ?undo param so a refresh won't resurface it.
  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      router.replace(`/trips/${tripId}/home`);
    }, 7000);
    return () => clearTimeout(timer);
  }, [tripId, router]);

  if (!visible) return null;

  function undo() {
    startTransition(async () => {
      await restoreExpense(expenseId);
      setVisible(false);
      // Changing the query (dropping ?undo) refetches Home on its own; no refresh race.
      router.replace(`/trips/${tripId}/home`);
    });
  }

  return (
    <div className="fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-[55] flex justify-center px-4">
      <div className="liquid-glass flex items-center gap-4 rounded-xl border border-white/20 px-4 py-3">
        <span className="text-sm">Expense deleted</span>
        <button
          type="button"
          onClick={undo}
          disabled={pending}
          className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-black transition-colors hover:bg-gray-100 disabled:opacity-40"
        >
          {pending ? "Restoring…" : "Undo"}
        </button>
      </div>
    </div>
  );
}
