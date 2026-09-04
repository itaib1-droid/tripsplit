"use client";

import { useActionState } from "react";
import { createPartnership } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import ColorPicker from "./ColorPicker";
import { ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

export default function PairForm({ defaultName }: { defaultName: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createPartnership,
    {},
  );

  return (
    <form action={formAction} className="space-y-4">
      <Field label="Your name" hint="What your partner sees next to expenses.">
        <input
          className={inputClass}
          name="display_name"
          required
          maxLength={40}
          defaultValue={defaultName}
          placeholder="Daniel"
        />
      </Field>

      <Field label="Your colour">
        <ColorPicker />
      </Field>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}

      <PrimaryButton type="submit" disabled={pending} className="w-full">
        {pending ? "Setting up…" : "Continue"}
      </PrimaryButton>
    </form>
  );
}
