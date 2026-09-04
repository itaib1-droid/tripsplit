"use client";

import { useActionState, useState } from "react";
import { createTrip } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import { CURRENCIES, CURRENCY_CODES } from "@/lib/currencies";
import { ErrorNote, Field, GlassButton, PrimaryButton, inputClass } from "./ui";

export default function NewTripForm() {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createTrip,
    {},
  );

  if (!open) {
    return (
      <PrimaryButton onClick={() => setOpen(true)} className="w-full">
        + New Trip
      </PrimaryButton>
    );
  }

  return (
    <form action={formAction} className="liquid-glass space-y-4 rounded-xl p-4">
      <h2 className="text-lg font-medium">New trip</h2>
      <Field label="Trip name">
        <input
          className={inputClass}
          name="name"
          required
          maxLength={80}
          autoFocus
          placeholder="Japan 2027"
        />
      </Field>
      <Field
        label="Base currency"
        hint="Every balance in this trip is stated in this currency."
      >
        <select className={inputClass} name="base_currency" defaultValue="ILS">
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code} className="bg-black">
              {CURRENCIES[code].symbol} {code} — {CURRENCIES[code].name}
            </option>
          ))}
        </select>
      </Field>
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <div className="flex gap-2">
        <GlassButton type="button" onClick={() => setOpen(false)} className="flex-1">
          Cancel
        </GlassButton>
        <PrimaryButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Creating…" : "Create trip"}
        </PrimaryButton>
      </div>
    </form>
  );
}
