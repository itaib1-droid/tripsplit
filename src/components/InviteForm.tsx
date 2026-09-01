"use client";

import { useActionState } from "react";
import { createInvite } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import { ErrorNote, PrimaryButton, inputClass } from "./ui";

export default function InviteForm({
  tripId,
  defaultEmail = "",
  submitLabel = "Create invite link",
}: {
  tripId: string;
  defaultEmail?: string;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createInvite,
    {},
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="trip_id" value={tripId} />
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
