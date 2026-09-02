import BottomNav from "@/components/BottomNav";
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
    <div className="min-h-[100svh] bg-[radial-gradient(120%_120%_at_20%_0%,#161616_0%,#0a0a0a_40%,#000000_100%)]">
      {/* On desktop the phone-width column is framed as a deliberate app panel
          (hairline sides + faint fill) so it reads as an intentional canvas
          rather than a lonely strip. On mobile the frame is invisible and the
          column simply is the screen. */}
      <div className="mx-auto min-h-[100svh] max-w-md lg:border-x lg:border-white/10 lg:bg-white/[0.015] lg:shadow-[0_0_80px_rgba(0,0,0,0.6)]">
        {/* .app-main reserves room for the nav, the + button and the iPhone
            home indicator. See globals.css. */}
        <main className="app-main px-4 pt-6">{children}</main>
      </div>
      <BottomNav />
      <RealtimeSync tripId={trip.id} />
    </div>
  );
}
