import { redirect } from "next/navigation";
import PairForm from "@/components/PairForm";
import { AuthShell } from "@/components/ui";
import { getPartnershipContext, getUser } from "@/lib/auth";

export default async function PairPage() {
  const user = await getUser();
  if (!user) redirect("/login");

  // Already paired (or profile created)? Straight to the trips.
  const context = await getPartnershipContext();
  if (context) redirect("/trips");

  const defaultName = (user.email ?? "").split("@")[0] ?? "";

  return (
    <AuthShell
      title="Set up your profile"
      subtitle="Create your profile, then invite your travel partner. You pair once — every trip after that is shared automatically."
    >
      <PairForm defaultName={defaultName} />
    </AuthShell>
  );
}
