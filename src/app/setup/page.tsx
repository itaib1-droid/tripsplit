import { redirect } from "next/navigation";
import SetupForm from "@/components/SetupForm";
import { AuthShell } from "@/components/ui";
import { getTripContext, getUser } from "@/lib/auth";

export default async function SetupPage() {
  const user = await getUser();
  if (!user) redirect("/login");

  const context = await getTripContext();
  if (context) redirect("/home");

  const defaultName = (user.email ?? "").split("@")[0] ?? "";

  return (
    <AuthShell
      title="Set up your trip"
      subtitle="One trip, two people. You can invite your partner in a moment."
    >
      <SetupForm defaultName={defaultName} />
    </AuthShell>
  );
}
