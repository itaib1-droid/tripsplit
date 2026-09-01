import Link from "next/link";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { AuthShell } from "@/components/ui";
import { signUp } from "@/app/auth/actions";
import { getUser } from "@/lib/auth";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await getUser()) redirect("/");
  const { next } = await searchParams;

  return (
    <AuthShell
      title="Create your account"
      subtitle="One account each. Your trip stays in sync across every device you log in from."
    >
      <AuthForm
        action={signUp}
        submitLabel="Sign Up"
        pendingLabel="Creating account…"
        next={next}
        passwordHint="At least 8 characters."
      />
      <div className="mt-6 text-sm text-gray-300">
        Already have an account?{" "}
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="text-white underline"
        >
          Log in
        </Link>
      </div>
    </AuthShell>
  );
}
