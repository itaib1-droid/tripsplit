import Link from "next/link";
import { redirect } from "next/navigation";
import JoinForm from "@/components/JoinForm";
import { AuthShell } from "@/components/ui";
import { getPartnershipContext, getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { PartnershipInvitePreview } from "@/lib/supabase/types";

export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const supabase = await createClient();
  const { data } = await supabase.rpc("partnership_invite_preview", {
    p_token: token,
  });
  const invite = (data as PartnershipInvitePreview[] | null)?.[0] ?? null;

  if (!invite) {
    return (
      <AuthShell
        title="This link is not valid"
        subtitle="Ask your partner to send a fresh invite from their account settings."
      >
        <Link href="/" className="text-sm text-white underline">
          Back to TripSplit
        </Link>
      </AuthShell>
    );
  }

  if (invite.status !== "pending" || invite.is_full) {
    return (
      <AuthShell
        title="This invite has been used"
        subtitle="This pairing already has both people. A partnership is exactly two."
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
        title={`${invite.inviter_name ?? "Your partner"} invited you`}
        subtitle={`They invited ${invite.invited_email}. Create an account to pair up — you will each have your own login, and share every trip.`}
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

  // Already paired? Nothing to join.
  const context = await getPartnershipContext();
  if (context) redirect("/trips");

  return (
    <AuthShell
      title={`Pair with ${invite.inviter_name ?? "your partner"}`}
      subtitle="They're waiting for you. Set your name and colour to join."
    >
      <JoinForm
        token={token}
        defaultName={(user.email ?? "").split("@")[0] ?? ""}
      />
    </AuthShell>
  );
}
