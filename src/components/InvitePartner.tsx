import CopyLink from "./CopyLink";
import InviteForm from "./InviteForm";
import { GlassCard } from "./ui";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/supabase/env";

/**
 * The second half of MVP item 1: invite the partner by email.
 *
 * There is no email provider wired up, so the invite is a shareable link the
 * inviter sends however they like. The token is what authorises joining, and
 * the 2-member cap is enforced in the database regardless.
 */
export default async function InvitePartner({ tripId }: { tripId: string }) {
  const supabase = await createClient();
  const { data: invite } = await supabase
    .from("trip_invites")
    .select("*")
    .eq("trip_id", tripId)
    .eq("status", "pending")
    .maybeSingle();

  return (
    <GlassCard className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">Invite your partner</h2>
        <p className="mt-1 text-sm text-gray-300">
          A trip is exactly two people. Send them this link — they make their own
          account and join.
        </p>
      </div>

      {invite ? (
        <div className="space-y-3">
          <p className="text-xs text-gray-500">
            Invite pending for {invite.invited_email}
          </p>
          <CopyLink url={`${siteUrl()}/join/${invite.token}`} />
          <details className="text-xs text-gray-500">
            <summary className="cursor-pointer">Send to a different email</summary>
            <div className="pt-3">
              <InviteForm
                tripId={tripId}
                defaultEmail={invite.invited_email}
                submitLabel="Replace invite"
              />
            </div>
          </details>
        </div>
      ) : (
        <InviteForm tripId={tripId} />
      )}
    </GlassCard>
  );
}
