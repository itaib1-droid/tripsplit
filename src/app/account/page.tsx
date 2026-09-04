import Link from "next/link";
import { logOut } from "@/app/auth/actions";
import InvitePartner from "@/components/InvitePartner";
import { ChangePasswordForm, ProfileForm } from "@/components/SettingsForms";
import TripTopBar from "@/components/TripTopBar";
import VideoBackground from "@/components/VideoBackground";
import { Avatar, GlassCard } from "@/components/ui";
import { requirePartnership } from "@/lib/auth";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm text-gray-300">{title}</h2>
      <GlassCard>{children}</GlassCard>
    </section>
  );
}

export default async function AccountPage() {
  const { partnershipId, me, partner, members } = await requirePartnership();

  return (
    <div className="relative min-h-[100svh]">
      <VideoBackground />
      <div className="relative mx-auto min-h-[100svh] max-w-md lg:border-x lg:border-white/10 lg:bg-black/20 lg:shadow-[0_0_80px_rgba(0,0,0,0.6)] lg:backdrop-blur-[2px]">
        <main className="app-main px-4 space-y-6">
          {/* Reuse the trip top bar styling to route back to the list. */}
          <TripTopBar tripName="Account" />

          <h1 className="text-2xl font-normal" style={{ letterSpacing: "-0.04em" }}>
            Account
          </h1>

          <Section title="Your profile">
            <p className="mb-4 text-xs text-gray-500">
              Your name and colour, shared across every trip.
            </p>
            <ProfileForm person={me} />
          </Section>

          <Section title="Your partner">
            <div className="mb-3 space-y-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center gap-2 text-sm">
                  <Avatar name={m.name} color={m.color} size={24} />
                  <span>{m.name}</span>
                  <span className="text-xs text-gray-500">{m.email}</span>
                  {m.id === me.id ? (
                    <span className="text-xs text-gray-500">· you</span>
                  ) : null}
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              {partner
                ? "You are paired. Every trip you create is shared with them."
                : "Waiting for your partner to join."}
            </p>
          </Section>

          {!partner ? <InvitePartner partnershipId={partnershipId} /> : null}

          <Section title="Password">
            <ChangePasswordForm />
          </Section>

          <form action={logOut}>
            <button
              type="submit"
              className="liquid-glass w-full rounded-lg border border-white/20 px-6 py-3 font-medium text-white transition-colors hover:bg-white hover:text-black"
            >
              Log Out
            </button>
          </form>

          <Link href="/trips" className="block text-center text-sm text-gray-400 underline">
            Back to your trips
          </Link>
        </main>
      </div>
    </div>
  );
}
