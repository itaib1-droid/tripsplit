"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { addSettlement } from "@/app/expenses/actions";
import type { SettlementFormState } from "@/app/expenses/actions";
import { CURRENCIES, type CurrencyCode } from "@/lib/currencies";
import { formatMinor, parseAmountToMinor } from "@/lib/money";
import type { PersonRow, SettlementMethod } from "@/lib/supabase/types";
import { Avatar, ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

const METHODS: { id: SettlementMethod; label: string }[] = [
  { id: "cash", label: "Cash" },
  { id: "bank_transfer", label: "Bank transfer" },
  { id: "other", label: "Other" },
];

export default function SettleForm({
  tripId,
  people,
  baseCurrency,
  defaultFrom,
  defaultTo,
  defaultAmount,
  outstandingMinor,
  today,
}: {
  tripId: string;
  people: PersonRow[];
  baseCurrency: CurrencyCode;
  defaultFrom: string;
  defaultTo: string;
  defaultAmount: string;
  outstandingMinor: number;
  today: string;
}) {
  const [state, formAction, pending] = useActionState<SettlementFormState, FormData>(
    addSettlement,
    {},
  );

  const [from, setFrom] = useState(defaultFrom);
  const [amount, setAmount] = useState(defaultAmount);
  const [method, setMethod] = useState<SettlementMethod>("cash");
  // Idempotency token, one per mount (see ExpenseForm).
  const [clientToken, setClientToken] = useState("");
  useEffect(() => {
    setClientToken(crypto.randomUUID());
  }, []);

  const to = people.find((p) => p.id !== from)?.id ?? defaultTo;
  const fromPerson = people.find((p) => p.id === from);
  const toPerson = people.find((p) => p.id === to);

  const decimals = CURRENCIES[baseCurrency].decimals;
  const amountMinor = parseAmountToMinor(amount, decimals);
  const valid = amountMinor !== null && amountMinor > 0 && from !== to;

  const settlesFully =
    amountMinor !== null && amountMinor === outstandingMinor && outstandingMinor > 0;

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="client_token" value={clientToken} />
      <input type="hidden" name="from_person" value={from} />
      <input type="hidden" name="to_person" value={to} />
      <input type="hidden" name="method" value={method} />

      <div className="liquid-glass rounded-xl p-4">
        <div className="flex items-center gap-3">
          <span className="text-3xl text-gray-500">
            {CURRENCIES[baseCurrency].symbol}
          </span>
          <input
            name="amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            aria-label="Amount"
            placeholder="0.00"
            className="w-full bg-transparent text-4xl font-light outline-none placeholder:text-gray-600"
            style={{ letterSpacing: "-0.04em" }}
          />
        </div>
        <p className="mt-3 text-xs text-gray-500">
          {outstandingMinor > 0
            ? settlesFully
              ? "This clears the balance exactly."
              : `Outstanding: ${formatMinor(outstandingMinor, baseCurrency)}`
            : "You are already settled up — this will create a new balance."}
        </p>
        <p className="mt-1 text-xs text-gray-500">
          Settlements are always recorded in {baseCurrency}, the trip&apos;s base
          currency.
        </p>
      </div>

      <div>
        <span className="mb-1.5 block text-sm text-gray-300">Who is paying</span>
        <div className="grid grid-cols-2 gap-2">
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              onClick={() => setFrom(person.id)}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                from === person.id
                  ? "bg-white text-black"
                  : "border border-white/20 text-gray-300 hover:text-white"
              }`}
            >
              <Avatar name={person.name} color={person.color} size={20} />
              {person.name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-500">
          {fromPerson?.name ?? "Someone"} pays {toPerson?.name ?? "someone"}.
        </p>
      </div>

      <div>
        <span className="mb-1.5 block text-sm text-gray-300">How</span>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMethod(m.id)}
              className={`rounded-lg px-3 py-2 text-xs transition-colors ${
                method === m.id
                  ? "bg-white text-black"
                  : "border border-white/20 text-gray-300 hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <Field label="Date">
        <input className={inputClass} type="date" name="date" defaultValue={today} required />
      </Field>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}

      {/* Pinned above the bottom nav: on a long form the primary action must
          never be something you have to scroll to find, or worse, something
          the nav is sitting on top of. */}
      <div className="app-actions -mx-4 mt-6 border-t border-white/10 bg-black/85 px-4 py-3 backdrop-blur">
        <div className="flex gap-2">
          <Link
            href={`/trips/${tripId}/home`}
            className="liquid-glass flex-1 rounded-lg border border-white/20 px-6 py-3 text-center font-medium text-white transition-colors hover:bg-white hover:text-black"
          >
            Cancel
          </Link>
          <PrimaryButton type="submit" disabled={!valid || pending} className="flex-1">
            {pending ? "Recording…" : "Record payment"}
          </PrimaryButton>
        </div>
      </div>
    </form>
  );
}
