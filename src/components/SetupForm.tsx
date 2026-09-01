"use client";

import { useActionState } from "react";
import { createTrip } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import { CURRENCIES, CURRENCY_CODES } from "@/lib/currencies";
import ColorPicker from "./ColorPicker";
import { ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

export default function SetupForm({ defaultName }: { defaultName: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createTrip,
    {},
  );

  return (
    <form action={formAction} className="space-y-4">
      <Field label="Trip name">
        <input
          className={inputClass}
          name="name"
          required
          maxLength={80}
          placeholder="Bali 2026"
        />
      </Field>

      <Field
        label="Base currency"
        hint="Every balance is stated in this currency. It is locked once the trip has expenses."
      >
        <select className={inputClass} name="base_currency" defaultValue="ILS">
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code} className="bg-black">
              {CURRENCIES[code].symbol} {code} — {CURRENCIES[code].name}
            </option>
          ))}
        </select>
      </Field>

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
        {pending ? "Creating trip…" : "Create Trip"}
      </PrimaryButton>
    </form>
  );
}
