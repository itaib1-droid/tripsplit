"use client";

import { useActionState } from "react";
import { acceptPartnershipInvite } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import ColorPicker from "./ColorPicker";
import { AVATAR_COLORS } from "@/lib/colors";
import { ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

export default function JoinForm({
  token,
  defaultName,
}: {
  token: string;
  defaultName: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    acceptPartnershipInvite,
    {},
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />

      <Field label="Your name" hint="What your partner sees next to expenses.">
        <input
          className={inputClass}
          name="display_name"
          required
          maxLength={40}
          defaultValue={defaultName}
          placeholder="Maya"
        />
      </Field>

      <Field label="Your colour">
        <ColorPicker defaultValue={AVATAR_COLORS[2]} />
      </Field>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}

      <PrimaryButton type="submit" disabled={pending} className="w-full">
        {pending ? "Joining…" : "Join"}
      </PrimaryButton>
    </form>
  );
}
