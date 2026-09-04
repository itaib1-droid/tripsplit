import { GlassCard } from "@/components/ui";
import SettleForm from "@/components/SettleForm";
import { requireTrip } from "@/lib/auth";
import { formatMinor, minorToInputString } from "@/lib/money";
import { getCurrency } from "@/lib/currencies";
import { loadBalance } from "@/lib/queries";
import { formatDate } from "@/lib/dates";

const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  other: "Other",
};

export default async function SettlePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { trip, members } = await requireTrip(tripId);
  const people = members;
  const { balance, settlements } = await loadBalance(
    trip.id,
    people.map((p) => p.id),
    trip.base_currency,
  );

  const decimals = getCurrency(trip.base_currency).decimals;

  // Default to clearing exactly what is outstanding, in the right direction.
  const defaultFrom = balance.debtorId ?? people[0]?.id ?? "";
  const defaultTo =
    balance.creditorId ?? people.find((p) => p.id !== defaultFrom)?.id ?? "";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Settle up
      </h1>

      <SettleForm
        tripId={trip.id}
        people={people}
        baseCurrency={trip.base_currency}
        defaultFrom={defaultFrom}
        defaultTo={defaultTo}
        defaultAmount={
          balance.amountMinor > 0
            ? minorToInputString(balance.amountMinor, decimals)
            : ""
        }
        outstandingMinor={balance.amountMinor}
        today={new Date().toISOString().slice(0, 10)}
      />

      {settlements.length > 0 ? (
        <section>
          <h2 className="mb-2 text-sm text-gray-300">Settled before</h2>
          <div className="space-y-2">
            {settlements.map((s) => {
              const from = people.find((p) => p.id === s.from_person);
              const to = people.find((p) => p.id === s.to_person);
              return (
                <GlassCard key={s.id} className="p-3">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>
                      <span style={{ color: from?.color }}>{from?.name}</span>
                      {" → "}
                      <span style={{ color: to?.color }}>{to?.name}</span>
                    </span>
                    <span className="tabular-nums">
                      {formatMinor(s.amount_minor, s.currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {METHOD_LABELS[s.method] ?? s.method} · {formatDate(s.date)}
                  </p>
                </GlassCard>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
