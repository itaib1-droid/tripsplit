import AddExpenseButton from "@/components/AddExpenseButton";
import FadeIn from "@/components/FadeIn";
import InvitePartner from "@/components/InvitePartner";
import { requireTripContext } from "@/lib/auth";

export default async function HomePage() {
  const { trip, me, partner } = await requireTripContext();

  return (
    <div className="space-y-6">
      <FadeIn duration={600}>
        <div>
          <p className="text-sm text-gray-300">{trip.name}</p>
          <p className="text-xs text-gray-500">
            {partner ? `${me.name} and ${partner.name}` : `Just ${me.name} so far`}
          </p>
        </div>
      </FadeIn>

      {!partner ? <InvitePartner tripId={trip.id} /> : null}

      <AddExpenseButton />
    </div>
  );
}
