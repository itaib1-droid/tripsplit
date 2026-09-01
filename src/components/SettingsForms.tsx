"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/auth/actions";
import type { AuthState } from "@/app/auth/actions";
import { updateProfile, updateTripSettings } from "@/app/trip/actions";
import type { FormState } from "@/app/trip/actions";
import { CURRENCIES, CURRENCY_CODES } from "@/lib/currencies";
import type { PersonRow, TripRow } from "@/lib/supabase/types";
import ColorPicker from "./ColorPicker";
import { ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

function Notice({ state }: { state: { error?: string; message?: string } }) {
  if (state.error) return <ErrorNote>{state.error}</ErrorNote>;
  if (state.message) {
    return <p className="text-sm text-gray-300">{state.message}</p>;
  }
  return null;
}

export function TripSettingsForm({
  trip,
  currencyLocked,
}: {
  trip: TripRow;
  currencyLocked: boolean;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateTripSettings,
    {},
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="trip_id" value={trip.id} />

      <Field label="Trip name">
        <input
          className={inputClass}
          name="name"
          required
          maxLength={80}
          defaultValue={trip.name}
        />
      </Field>

      <Field
        label="Base currency"
        hint={
          currencyLocked
            ? "Locked: every expense stored a converted amount against this currency, so changing it now would make past balances wrong."
            : "Can still be changed while the trip has no expenses."
        }
      >
        <select
          className={inputClass}
          name="base_currency"
          defaultValue={trip.base_currency}
          disabled={currencyLocked}
        >
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code} className="bg-black">
              {CURRENCIES[code].symbol} {code} — {CURRENCIES[code].name}
            </option>
          ))}
        </select>
        {currencyLocked ? (
          <input type="hidden" name="base_currency" value={trip.base_currency} />
        ) : null}
      </Field>

      <Notice state={state} />

      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save trip"}
      </PrimaryButton>
    </form>
  );
}

export function ProfileForm({ person }: { person: PersonRow }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateProfile,
    {},
  );

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="person_id" value={person.id} />

      <Field label="Your name">
        <input
          className={inputClass}
          name="name"
          required
          maxLength={40}
          defaultValue={person.name}
        />
      </Field>

      <Field label="Your colour">
        <ColorPicker defaultValue={person.color} />
      </Field>

      <Notice state={state} />

      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save profile"}
      </PrimaryButton>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    changePassword,
    {},
  );

  return (
    <form action={formAction} className="space-y-4">
      <Field label="New password" hint="At least 8 characters.">
        <input
          className={inputClass}
          type="password"
          name="password"
          autoComplete="new-password"
          required
        />
      </Field>

      <Field label="Confirm new password">
        <input
          className={inputClass}
          type="password"
          name="confirm"
          autoComplete="new-password"
          required
        />
      </Field>

      <Notice state={state} />

      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Updating…" : "Change password"}
      </PrimaryButton>
    </form>
  );
}
