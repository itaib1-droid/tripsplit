import Link from "next/link";
import ActivityFeed from "@/components/ActivityFeed";
import AddExpenseButton from "@/components/AddExpenseButton";
import BalanceStatement from "@/components/BalanceStatement";
import ExpenseRow from "@/components/ExpenseRow";
import FadeIn from "@/components/FadeIn";
import InvitePartner from "@/components/InvitePartner";
import { GlassCard } from "@/components/ui";
import { requireTripContext } from "@/lib/auth";
import { describeBalance } from "@/lib/balance";
import { formatMinor } from "@/lib/money";
import { loadActivity, loadBalance } from "@/lib/queries";

const RECENT_COUNT = 5;

export default async function HomePage() {
  const { trip, me, partner, people } = await requireTripContext();
  const [{ expenses, balance }, activity] = await Promise.all([
    loadBalance(trip.id, people.map((p) => p.id), trip.base_currency),
    loadActivity(trip.id, 8),
  ]);

  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const statement = describeBalance(balance, names, (minor) =>
    formatMinor(minor, trip.base_currency),
  );

  const recent = expenses.slice(0, RECENT_COUNT);

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <p className="text-sm text-gray-300">{trip.name}</p>
        <p className="text-xs text-gray-500">
          {balance.expenseCount} {balance.expenseCount === 1 ? "expense" : "expenses"}
        </p>
      </div>

      {/* The balance is the largest element on the screen. */}
      <section>
        <BalanceStatement
          text={statement}
          className="text-3xl font-normal md:text-4xl"
        />

        {!balance.settled ? (
          <FadeIn delay={600} duration={700}>
            <Link
              href="/settle"
              className="mt-4 inline-block rounded-lg bg-white px-6 py-3 font-medium text-black transition-colors hover:bg-gray-100"
            >
              Settle up
            </Link>
          </FadeIn>
        ) : null}
      </section>

      <FadeIn delay={200} duration={700}>
        <div className="grid grid-cols-2 gap-2">
          <GlassCard className="p-3">
            <p className="text-xs text-gray-300">Total spent</p>
            <p className="mt-1 text-xl tabular-nums">
              {formatMinor(balance.totalSpentMinor, trip.base_currency)}
            </p>
          </GlassCard>

          <GlassCard className="p-3">
            <p className="text-xs text-gray-300">Each person owes</p>
            <p className="mt-1 text-xl tabular-nums">
              {formatMinor(
                balance.perPerson[me.id]?.owedMinor ?? 0,
                trip.base_currency,
              )}
            </p>
            <p className="mt-0.5 text-xs text-gray-500">your share</p>
          </GlassCard>

          {people.map((person) => (
            <GlassCard key={person.id} className="p-3">
              <p className="text-xs" style={{ color: person.color }}>
                {person.name} paid
              </p>
              <p className="mt-1 text-xl tabular-nums">
                {formatMinor(
                  balance.perPerson[person.id]?.paidMinor ?? 0,
                  trip.base_currency,
                )}
              </p>
            </GlassCard>
          ))}
        </div>
      </FadeIn>

      {!partner ? <InvitePartner tripId={trip.id} /> : null}

      <section>
        <h2 className="mb-2 text-sm text-gray-300">Recent</h2>
        {recent.length === 0 ? (
          <GlassCard>
            <p className="text-sm text-gray-300">
              No expenses yet. Tap + to add the first one.
            </p>
          </GlassCard>
        ) : (
          <FadeIn delay={350} duration={700}>
            <div className="space-y-2">
              {recent.map((expense) => (
                <ExpenseRow
                  key={expense.id}
                  expense={expense}
                  people={people}
                  baseCurrency={trip.base_currency}
                />
              ))}
            </div>
          </FadeIn>
        )}
      </section>

      <ActivityFeed activity={activity} people={people} />

      <AddExpenseButton />
    </div>
  );
}
