import Link from "next/link";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { AuthShell } from "@/components/ui";
import { logIn } from "@/app/auth/actions";
import { getUser } from "@/lib/auth";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await getUser()) redirect("/");
  const { next } = await searchParams;

  return (
    <AuthShell title="Welcome back" subtitle="Pick up where the two of you left off.">
      <AuthForm
        action={logIn}
        submitLabel="Log In"
        pendingLabel="Logging in…"
        next={next}
      />
      <div className="mt-4 text-sm text-gray-300">
        <Link href="/forgot-password" className="text-white underline">
          Forgot your password?
        </Link>
      </div>
      <div className="mt-2 text-sm text-gray-300">
        New here?{" "}
        <Link
          href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"}
          className="text-white underline"
        >
          Create an account
        </Link>
      </div>
    </AuthShell>
  );
}
