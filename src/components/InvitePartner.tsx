import CopyLink from "./CopyLink";
import InviteForm from "./InviteForm";
import { GlassCard } from "./ui";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/supabase/env";

/**
 * The one-time pairing step: invite your travel partner by email. Done once,
 * ever — every trip afterwards is created with both of you already members.
 *
 * No email provider is wired up, so the invite is a shareable link; the token
 * authorises joining and the 2-member cap is enforced in the database.
 */
export default async function InvitePartner({
  partnershipId,
}: {
  partnershipId: string;
}) {
  const supabase = await createClient();
  const { data: invite } = await supabase
    .from("partnership_invites")
    .select("*")
    .eq("partnership_id", partnershipId)
    .eq("status", "pending")
    .maybeSingle();

  return (
    <GlassCard className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">Invite your partner</h2>
        <p className="mt-1 text-sm text-gray-300">
          Link your accounts once. Send this link — they make their own account
          and join, and you&apos;ll share every trip from then on.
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
                defaultEmail={invite.invited_email}
                submitLabel="Replace invite"
              />
            </div>
          </details>
        </div>
      ) : (
        <InviteForm />
      )}
    </GlassCard>
  );
}
