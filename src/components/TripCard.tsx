import Link from "next/link";
import { describeBalance, type BalanceResult } from "@/lib/balance";
import { formatMinor } from "@/lib/money";
import type { PartnershipMemberRow, TripRow } from "@/lib/supabase/types";

export default function TripCard({
  trip,
  balance,
  members,
}: {
  trip: TripRow;
  balance: BalanceResult;
  members: PartnershipMemberRow[];
}) {
  const names = Object.fromEntries(members.map((m) => [m.id, m.name]));
  const snapshot = describeBalance(balance, names, (m) =>
    formatMinor(m, trip.base_currency),
  ).replace("\n", " ");

  return (
    <Link
      href={`/trips/${trip.id}/home`}
      className="liquid-glass block rounded-xl p-4 transition-colors hover:bg-white/5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-lg font-medium">{trip.name}</span>
        <span className="shrink-0 text-xs text-gray-500">
          {balance.expenseCount} {balance.expenseCount === 1 ? "expense" : "expenses"}
        </span>
      </div>
      <p
        className={`mt-1 text-sm ${balance.settled ? "text-gray-300" : "text-white"}`}
      >
        {snapshot}
      </p>
      <p className="mt-2 text-xs text-gray-500">
        {formatMinor(balance.totalSpentMinor, trip.base_currency)} total ·{" "}
        {trip.base_currency}
      </p>
    </Link>
  );
}
