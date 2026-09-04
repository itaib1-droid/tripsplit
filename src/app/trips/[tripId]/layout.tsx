import BottomNav from "@/components/BottomNav";
import RealtimeSync from "@/components/RealtimeSync";
import TripTopBar from "@/components/TripTopBar";
import VideoBackground from "@/components/VideoBackground";
import { requireTrip } from "@/lib/auth";

export default async function TripLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  // Validates the trip belongs to the signed-in user's partnership, else
  // redirects to /pair, /login or /trips as appropriate.
  const { trip } = await requireTrip(tripId);

  return (
    <div className="relative min-h-[100dvh]">
      <VideoBackground />

      <div className="relative mx-auto min-h-[100dvh] max-w-md lg:border-x lg:border-white/10 lg:bg-black/20 lg:shadow-[0_0_80px_rgba(0,0,0,0.6)] lg:backdrop-blur-[2px]">
        <main className="app-main px-4">
          <TripTopBar tripName={trip.name} />
          {children}
        </main>
      </div>

      <BottomNav tripId={tripId} />
      <RealtimeSync tripId={tripId} />
    </div>
  );
}
