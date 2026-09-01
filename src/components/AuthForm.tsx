"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { AuthState } from "@/app/auth/actions";
import { ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

export default function AuthForm({
  action,
  submitLabel,
  pendingLabel,
  next,
  passwordHint,
}: {
  action: (state: AuthState, formData: FormData) => Promise<AuthState>;
  submitLabel: string;
  pendingLabel: string;
  next?: string;
  passwordHint?: string;
}) {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    action,
    {},
  );

  // Kept in state so a failed attempt does not wipe what you typed — otherwise
  // you cannot see which address you submitted.
  const [email, setEmail] = useState("");

  return (
    <form action={formAction} className="space-y-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <Field label="Email">
        <input
          className={inputClass}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>

      <Field label="Password" hint={passwordHint}>
        <input
          className={inputClass}
          type="password"
          name="password"
          autoComplete="current-password"
          required
          placeholder="••••••••"
        />
      </Field>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.message ? (
        <p className="rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-sm text-gray-300">
          {state.message}{" "}
          <Link href="/login" className="underline">
            Log in
          </Link>
        </p>
      ) : null}

      <PrimaryButton type="submit" disabled={pending} className="w-full">
        {pending ? pendingLabel : submitLabel}
      </PrimaryButton>
    </form>
  );
}
