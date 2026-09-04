import Link from "next/link";
import FadeIn from "@/components/FadeIn";
import InvitePartner from "@/components/InvitePartner";
import NewTripForm from "@/components/NewTripForm";
import TripCard from "@/components/TripCard";
import TripListRealtime from "@/components/TripListRealtime";
import VideoBackground from "@/components/VideoBackground";
import { GlassCard, Avatar } from "@/components/ui";
import { requirePartnership } from "@/lib/auth";
import { loadPartnershipTrips } from "@/lib/queries";

export default async function TripListPage() {
  const { partnershipId, me, partner, members } = await requirePartnership();
  const trips = await loadPartnershipTrips(
    partnershipId,
    members.map((m) => m.id),
  );

  return (
    <div className="relative min-h-[100svh]">
      <VideoBackground />
      <div className="relative mx-auto min-h-[100svh] max-w-md lg:border-x lg:border-white/10 lg:bg-black/20 lg:shadow-[0_0_80px_rgba(0,0,0,0.6)] lg:backdrop-blur-[2px]">
        <main className="app-main px-4">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <p className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
                Your trips
              </p>
              <p className="text-xs text-gray-500">
                {partner ? `${me.name} and ${partner.name}` : me.name}
              </p>
            </div>
            <Link
              href="/account"
              aria-label="Account"
              className="liquid-glass flex h-11 w-11 items-center justify-center rounded-full"
            >
              <Avatar name={me.name} color={me.color} size={30} />
            </Link>
          </div>

          {!partner ? (
            <div className="mb-6">
              <InvitePartner partnershipId={partnershipId} />
            </div>
          ) : null}

          <div className="mb-6">
            <NewTripForm />
          </div>

          {trips.length === 0 ? (
            <GlassCard>
              <p className="text-sm text-gray-300">
                No trips yet. Tap “+ New Trip” to start your first one.
              </p>
            </GlassCard>
          ) : (
            <FadeIn duration={600}>
              <div className="space-y-2">
                {trips.map(({ trip, balance }) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    balance={balance}
                    members={members}
                  />
                ))}
              </div>
            </FadeIn>
          )}
        </main>
      </div>
      <TripListRealtime partnershipId={partnershipId} />
    </div>
  );
}
