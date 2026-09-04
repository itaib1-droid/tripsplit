"use client";

import { useActionState } from "react";
import { createPartnershipInvite } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import { ErrorNote, PrimaryButton, inputClass } from "./ui";

export default function InviteForm({
  defaultEmail = "",
  submitLabel = "Create invite link",
}: {
  defaultEmail?: string;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createPartnershipInvite,
    {},
  );

  return (
    <form action={formAction} className="space-y-3">
      <input
        className={inputClass}
        type="email"
        name="email"
        required
        defaultValue={defaultEmail}
        placeholder="partner@example.com"
      />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <PrimaryButton type="submit" disabled={pending} className="w-full">
        {pending ? "Creating…" : submitLabel}
      </PrimaryButton>
    </form>
  );
}
