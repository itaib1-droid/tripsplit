import Link from "next/link";
import { redirect } from "next/navigation";
import JoinForm from "@/components/JoinForm";
import { AuthShell } from "@/components/ui";
import { getTripContext, getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { InvitePreview } from "@/lib/supabase/types";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const supabase = await createClient();
  const { data } = await supabase.rpc("invite_preview", { p_token: token });
  const invite = (data as InvitePreview[] | null)?.[0] ?? null;

  if (!invite) {
    return (
      <AuthShell
        title="This link is not valid"
        subtitle="Ask your partner to send a fresh invite from the app's Settings."
      >
        <Link href="/" className="text-sm text-white underline">
          Back to TripSplit
        </Link>
      </AuthShell>
    );
  }

  if (invite.status !== "pending" || invite.trip_is_full) {
    return (
      <AuthShell
        title="This invite has been used"
        subtitle={`${invite.trip_name} already has both of its people. A trip is capped at two.`}
      >
        <Link href="/login" className="text-sm text-white underline">
          Log in instead
        </Link>
      </AuthShell>
    );
  }

  const user = await getUser();

  if (!user) {
    const next = `/join/${token}`;
    return (
      <AuthShell
        title={`Join ${invite.trip_name}`}
        subtitle={`${invite.inviter_name ?? "Your partner"} invited ${invite.invited_email}. Create an account to join — you will each have your own login.`}
      >
        <div className="flex flex-col gap-3">
          <Link
            href={`/signup?next=${encodeURIComponent(next)}`}
            className="rounded-lg bg-white px-6 py-3 text-center font-medium text-black transition-colors hover:bg-gray-100"
          >
            Sign Up
          </Link>
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            className="liquid-glass rounded-lg border border-white/20 px-6 py-3 text-center font-medium text-white transition-colors hover:bg-white hover:text-black"
          >
            I already have an account
          </Link>
        </div>
      </AuthShell>
    );
  }

  // Already on a trip? Nothing to join.
  const context = await getTripContext();
  if (context) redirect("/home");

  return (
    <AuthShell
      title={`Join ${invite.trip_name}`}
      subtitle={`${invite.inviter_name ?? "Your partner"} is waiting for you.`}
    >
      <JoinForm
        token={token}
        defaultName={(user.email ?? "").split("@")[0] ?? ""}
      />
    </AuthShell>
  );
}
