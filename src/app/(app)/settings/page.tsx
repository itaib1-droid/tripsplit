import { logOut } from "@/app/auth/actions";
import InvitePartner from "@/components/InvitePartner";
import {
  ChangePasswordForm,
  ProfileForm,
  TripSettingsForm,
} from "@/components/SettingsForms";
import { Avatar, GlassCard } from "@/components/ui";
import { requireTripContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 text-sm text-gray-300">{title}</h2>
      <GlassCard>{children}</GlassCard>
    </section>
  );
}

export default async function SettingsPage() {
  const { trip, me, partner, people } = await requireTripContext();

  const supabase = await createClient();
  const { count } = await supabase
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("trip_id", trip.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
        Settings
      </h1>

      <Section title="Trip">
        <TripSettingsForm trip={trip} currencyLocked={(count ?? 0) > 0} />
      </Section>

      <Section title="People">
        <div className="mb-4 space-y-2">
          {people.map((person) => (
            <div key={person.id} className="flex items-center gap-2 text-sm">
              <Avatar name={person.name} color={person.color} size={24} />
              <span>{person.name}</span>
              <span className="text-xs text-gray-500">{person.email}</span>
              {person.id === me.id ? (
                <span className="text-xs text-gray-500">· you</span>
              ) : null}
            </div>
          ))}
        </div>
        <p className="mb-4 text-xs text-gray-500">
          {partner
            ? "This trip is full — two people, as designed."
            : "Waiting for your partner to join."}
        </p>
        <ProfileForm person={me} />
      </Section>

      {!partner ? <InvitePartner tripId={trip.id} /> : null}

      <Section title="Password">
        <ChangePasswordForm />
      </Section>

      <Section title="Export">
        <p className="mb-3 text-sm text-gray-300">
          Download every expense, settlement and the running balance as an Excel
          workbook (.xlsx).
        </p>
        <a
          href="/api/export"
          className="inline-block rounded-lg bg-white px-6 py-3 font-medium text-black transition-colors hover:bg-gray-100"
        >
          Export to Excel
        </a>
      </Section>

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
