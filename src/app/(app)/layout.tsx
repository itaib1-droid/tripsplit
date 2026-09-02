import BottomNav from "@/components/BottomNav";
import VideoBackground from "@/components/VideoBackground";
import RealtimeSync from "@/components/RealtimeSync";
import { requireTripContext } from "@/lib/auth";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Sends signed-out users to /login and trip-less users to /setup.
  const { trip } = await requireTripContext();

  return (
    <div className="relative min-h-[100svh]">
      <VideoBackground />

      {/* On desktop the phone-width column is framed as a deliberate app panel
          over the footage. On mobile the frame is invisible and the column is
          the screen. A faint frosted fill on desktop lifts the content off the
          moving background for readability. */}
      <div className="relative mx-auto min-h-[100svh] max-w-md lg:border-x lg:border-white/10 lg:bg-black/20 lg:shadow-[0_0_80px_rgba(0,0,0,0.6)] lg:backdrop-blur-[2px]">
        {/* .app-main reserves room for the nav, the + button and the iPhone
            home indicator. See globals.css. */}
        <main className="app-main px-4 pt-6">{children}</main>
      </div>
      <BottomNav />
      <RealtimeSync tripId={trip.id} />
    </div>
  );
}
