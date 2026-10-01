import Link from "next/link";
import ResetRequestForm from "@/components/ResetRequestForm";
import { AuthShell, ErrorNote } from "@/components/ui";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we'll send you a link to set a new one."
    >
      {error ? (
        <div className="mb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}

      <ResetRequestForm />

      <div className="mt-6 text-sm text-gray-300">
        Remembered it?{" "}
        <Link href="/login" className="text-white underline">
          Back to log in
        </Link>
      </div>
    </AuthShell>
  );
}
