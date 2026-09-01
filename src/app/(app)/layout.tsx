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
      {/* pb-40 clears the floating + button (bottom-24 + h-14 = 152px), so the
          last card on a screen is never hidden underneath it. */}
      <main className="mx-auto max-w-md px-4 pt-6 pb-40">{children}</main>
      <BottomNav />
      <RealtimeSync tripId={trip.id} />
    </div>
  );
}
