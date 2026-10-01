import Link from "next/link";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/SettingsForms";
import { AuthShell } from "@/components/ui";
import { getUser } from "@/lib/auth";

export default async function ResetPasswordPage() {
  // Reaching this page means the recovery link was exchanged for a session in
  // the callback route. No session => the link was never followed (or expired),
  // so send them back to request a fresh one rather than show a dead form.
  const user = await getUser();
  if (!user) {
    redirect(
      "/forgot-password?error=" +
        encodeURIComponent(
          "Open the reset link from your email to set a new password.",
        ),
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Set it below — then you're back in."
    >
      <ChangePasswordForm />

      <div className="mt-6 text-sm text-gray-300">
        <Link href="/" className="text-white underline">
          Go to TripSplit
        </Link>
      </div>
    </AuthShell>
  );
}
