"use client";

import { useActionState, useState } from "react";
import type { AuthState } from "@/app/auth/actions";
import { requestPasswordReset } from "@/app/auth/actions";
import { ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

export default function ResetRequestForm() {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    requestPasswordReset,
    {},
  );
  const [email, setEmail] = useState("");

  return (
    <form action={formAction} className="space-y-4">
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

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {state.message ? (
        <p className="rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-sm text-gray-300">
          {state.message}
        </p>
      ) : null}

      <PrimaryButton type="submit" disabled={pending} className="w-full">
        {pending ? "Sending…" : "Send reset link"}
      </PrimaryButton>
    </form>
  );
}
