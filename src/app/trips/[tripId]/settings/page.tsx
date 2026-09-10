import DeleteTripButton from "@/components/DeleteTripButton";
import { TripSettingsForm } from "@/components/SettingsForms";
import { GlassCard } from "@/components/ui";
import { requireTrip } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm text-gray-300">{title}</h2>
      <GlassCard>{children}</GlassCard>
    </section>
  );
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const { trip } = await requireTrip(tripId);

  const supabase = await createClient();
  const { count } = await supabase
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", trip.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Trip settings
      </h1>

      <Section title="This trip">
        <TripSettingsForm trip={trip} currencyLocked={(count ?? 0) > 0} />
      </Section>

      <Section title="Export">
        <p className="mb-3 text-sm text-gray-300">
          Download this trip&apos;s expenses, settlements and running balance as
          an Excel workbook (.xlsx).
        </p>
        <a
          href={`/api/export?trip=${trip.id}`}
          className="inline-block rounded-lg bg-white px-6 py-3 font-medium text-black transition-colors hover:bg-gray-100"
        >
          Export to Excel
        </a>
      </Section>

      <Section title="Danger zone">
        <p className="mb-3 text-sm text-gray-300">
          Permanently delete this trip and everything in it. Your partnership and
          your other trips are not affected.
        </p>
        <DeleteTripButton
          tripId={trip.id}
          tripName={trip.name}
          expenseCount={count ?? 0}
        />
      </Section>

      <p className="text-center text-xs text-gray-500">
        Your profile, partner and password are in your account, from the Trip
        List.
      </p>
    </div>
  );
}
