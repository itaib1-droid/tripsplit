import { logOut } from "@/app/auth/actions";
import { GlassCard } from "@/components/ui";
import { requireTripContext } from "@/lib/auth";

export default async function SettingsPage() {
  const { trip, me } = await requireTripContext();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Settings
      </h1>

      <GlassCard>
        <p className="text-sm text-gray-300">{trip.name}</p>
        <p className="mt-1 text-xs text-gray-500">Signed in as {me.email}</p>
      </GlassCard>

      <form action={logOut}>
        <button
          type="submit"
          className="liquid-glass w-full rounded-lg border border-white/20 px-6 py-3 font-medium text-white transition-colors hover:bg-white hover:text-black"
        >
          Log Out
        </button>
      </form>
    </div>
  );
}
