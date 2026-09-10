"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteTrip } from "@/app/trip/actions";

/**
 * Two-step trip delete. Removes the whole trip and its history, so it takes a
 * deliberate confirm and a typed match of the trip name. Navigates to the Trip
 * List client-side afterward (the trip is gone, so the server must not try to
 * re-render it).
 */
export default function DeleteTripButton({
  tripId,
  tripName,
  expenseCount,
}: {
  tripId: string;
  tripName: string;
  expenseCount: number;
}) {
  const [armed, setArmed] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const matches = confirmText.trim() === tripName.trim();

  function onConfirm() {
    if (!matches) return;
    startTransition(async () => {
      await deleteTrip(tripId);
      router.replace("/trips");
      router.refresh();
    });
  }

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        className="w-full rounded-lg border border-white/20 px-6 py-3 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black"
      >
        Delete this trip
      </button>
    );
  }

  return (
    <div className="liquid-glass rounded-xl p-4">
      <p className="mb-3 text-sm">
        Delete <span className="font-medium">{tripName}</span> and all{" "}
        {expenseCount} {expenseCount === 1 ? "expense" : "expenses"}, settlements
        and history? This cannot be undone. Your other trips are unaffected.
      </p>
      <label className="mb-3 block text-xs text-gray-400">
        Type the trip name to confirm
        <input
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder={tripName}
          autoFocus
          className="mt-1 w-full rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/50"
        />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            setArmed(false);
            setConfirmText("");
          }}
          disabled={pending}
          className="flex-1 rounded-lg border border-white/20 px-4 py-2.5 text-sm text-gray-300 transition-colors hover:bg-white hover:text-black disabled:opacity-40"
        >
          Keep it
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={!matches || pending}
          className="flex-1 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Deleting…" : "Delete trip"}
        </button>
      </div>
    </div>
  );
}
