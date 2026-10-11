"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ExpenseFormState } from "@/app/expenses/actions";
import { CATEGORIES, CATEGORY_IDS, type CategoryId } from "@/lib/categories";
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from "@/lib/currencies";
import { convertMinor, formatMinor, parseAmountToMinor } from "@/lib/money";
import {
  SPLIT_METHODS,
  allocateEqually,
  computeSplit,
  type SplitMethod,
} from "@/lib/split";
import type { PersonRow } from "@/lib/supabase/types";
import { cacheRate, getCachedRate } from "@/lib/fx-cache";
import { buildExpenseWrite } from "@/lib/offline-mutations";
import { useOfflineQueue } from "./OfflineQueueProvider";
import CategoryIcon from "./CategoryIcon";
import { Avatar, ErrorNote, Field, PrimaryButton, inputClass } from "./ui";

export type ExpenseFormDefaults = {
  currency: CurrencyCode;
  category: CategoryId;
  splitMethod: SplitMethod;
  paidBy: string;
  date: string;
  exchangeRate: string;
  lastRates?: Partial<Record<CurrencyCode, string>>;
};

export type ExpenseInitialValues = ExpenseFormDefaults & {
  id: string;
  description: string;
  amount: string;
  note: string;
  /** Per-person share as an editable string, in the expense currency. */
  splitValues: Record<string, string>;
};

export default function ExpenseForm({
  tripId,
  people,
  baseCurrency,
  defaults,
  initial,
  action,
  submitLabel,
  onCancelHref,
  onClose,
  children,
}: {
  tripId: string;
  people: PersonRow[];
  baseCurrency: CurrencyCode;
  defaults: ExpenseFormDefaults;
  initial?: ExpenseInitialValues;
  action: (
    state: ExpenseFormState,
    formData: FormData,
  ) => Promise<ExpenseFormState>;
  submitLabel: string;
  /** Edit route: a Link target for Cancel. */
  onCancelHref?: string;
  /** Overlay (add): close the drawer — also called after a successful enqueue. */
  onClose?: () => void;
  children?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState<ExpenseFormState, FormData>(
    action,
    {},
  );
  const { online, enqueue } = useOfflineQueue();
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Adding a NEW expense always goes through the offline queue: build the same
  // RPC payload client-side, enqueue it (idempotent by client_token), and let
  // the provider flush it immediately when online. This is what lets the form
  // live in an overlay with no navigation to open or close — and it makes
  // online and offline add behave identically. Editing an existing expense
  // still uses the server action, and is blocked while offline.
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (initial) {
      if (!online) {
        e.preventDefault();
        setOfflineError("You can edit this expense once you're back online.");
      }
      return; // online edit: let the server action run
    }
    e.preventDefault();
    setOfflineError(null);
    setSubmitting(true);
    const fd = new FormData(e.currentTarget);
    const cur = String(fd.get("currency") ?? "") as CurrencyCode;
    const manualRate = String(fd.get("exchange_rate") ?? "").trim();
    const result = buildExpenseWrite({
      tripId,
      baseCurrency,
      members: people.map((p) => ({ id: p.id })),
      description: String(fd.get("description") ?? ""),
      category: String(fd.get("category") ?? ""),
      currency: cur,
      paidBy: String(fd.get("paid_by") ?? ""),
      method: String(fd.get("split_method") ?? "") as SplitMethod,
      date: String(fd.get("date") ?? ""),
      note: String(fd.get("note") ?? ""),
      amount: String(fd.get("amount") ?? ""),
      splitValues: Object.fromEntries(
        people.map((p) => [p.id, String(fd.get(`split_${p.id}`) ?? "")]),
      ),
      clientToken: String(fd.get("client_token") ?? ""),
      cachedRate:
        cur === baseCurrency
          ? null
          : manualRate
            ? { rate: manualRate, date: date, cachedAt: 0 }
            : getCachedRate(cur, baseCurrency),
    });
    if ("error" in result) {
      setOfflineError(result.error);
      setSubmitting(false);
      return;
    }
    await enqueue(result.write);
    setSubmitting(false);
    onClose?.(); // close the overlay; the optimistic/synced row shows behind it
  }

  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [currency, setCurrency] = useState<CurrencyCode>(
    initial?.currency ?? defaults.currency,
  );
  const [category, setCategory] = useState<CategoryId>(
    initial?.category ?? defaults.category,
  );
  const [paidBy, setPaidBy] = useState(initial?.paidBy ?? defaults.paidBy);
  const [method, setMethod] = useState<SplitMethod>(
    initial?.splitMethod ?? defaults.splitMethod,
  );
  const [date, setDate] = useState(initial?.date ?? defaults.date);
  const [rate, setRate] = useState(initial?.exchangeRate ?? defaults.exchangeRate);
  // How the current rate got there, for the note under the field.
  type RateStatus = "idle" | "loading" | "live" | "manual" | "failed" | "cached";
  const [rateStatus, setRateStatus] = useState<RateStatus>(
    initial?.exchangeRate ? "manual" : "idle",
  );
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [splitValues, setSplitValues] = useState<Record<string, string>>(
    initial?.splitValues ?? {},
  );

  // Idempotency: one token per form mount. Generated in an effect (client-only)
  // to avoid an SSR/hydration mismatch. A successful add navigates away, so the
  // next add remounts with a fresh token; retries of THIS submit reuse it, so a
  // dropped-response double-tap dedupes to one expense.
  const [clientToken, setClientToken] = useState("");
  useEffect(() => {
    setClientToken(crypto.randomUUID());
  }, []);

  // Default the date to the device's today, not the server's.
  useEffect(() => {
    if (initial) return;
    const local = new Date();
    const localToday = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, "0")}-${String(local.getDate()).padStart(2, "0")}`;
    setDate((current) => (current === defaults.date ? localToday : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pull today's rate from the same-origin FX proxy and fill the field, unless
  // the user has typed their own. This is a preview and a convenience; the
  // server fetches the authoritative rate again at save time.
  async function loadLiveRate(from: CurrencyCode) {
    setRateStatus("loading");
    try {
      const res = await fetch(
        `/api/fx-rate?from=${from}&to=${baseCurrency}`,
        { cache: "no-store" },
      );
      if (!res.ok) throw new Error("rate unavailable");
      const data: { rate: string; date: string } = await res.json();
      setRate(data.rate);
      setRateDate(data.date);
      setRateStatus("live");
      // Remember it so this currency can still be added while offline.
      cacheRate(from, baseCurrency, data.rate, data.date);
    } catch {
      // Offline (or the proxy failed): fall back to the last rate we cached for
      // this currency, so a foreign-currency expense can still be entered. The
      // rate shown here is the rate that will be saved, flagged approximate.
      const cached = getCachedRate(from, baseCurrency);
      if (cached) {
        setRate(cached.rate);
        setRateDate(cached.date);
        setRateStatus("cached");
      } else {
        setRateStatus("failed");
      }
    }
  }

  // A new foreign-currency expense should arrive with the rate already filled.
  useEffect(() => {
    if (initial) return;
    if (currency !== baseCurrency && rate === "") {
      void loadLiveRate(currency);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const decimals = CURRENCIES[currency].decimals;
  const amountMinor = parseAmountToMinor(amount, decimals);
  const isForeign = currency !== baseCurrency;

  const orderedValues = useMemo(
    () => people.map((p) => splitValues[p.id] ?? ""),
    [people, splitValues],
  );

  const split = useMemo(
    () => computeSplit(method, amountMinor ?? -1, orderedValues, decimals),
    [method, amountMinor, orderedValues, decimals],
  );

  const convertedMinor =
    isForeign && amountMinor !== null
      ? convertMinor(amountMinor, rate, decimals, CURRENCIES[baseCurrency].decimals)
      : null;

  /**
   * Switching currency refills the rate with the last one used for it, so a
   * USD expense on an ILS trip does not ask for the rate every single time.
   */
  function chooseCurrency(next: CurrencyCode) {
    setCurrency(next);
    setRateDate(null);
    if (next === baseCurrency) {
      setRate("");
      setRateStatus("idle");
      return;
    }
    // Fetch today's rate. If the user typed their own, keep it as an override.
    if (rateStatus === "manual" && rate !== "") return;
    setRate("");
    void loadLiveRate(next);
  }

  /** Percentage quick-sets. The 50/50 default stays; these are one-tap shortcuts. */
  function setPercentAllTo(personId: string) {
    setSplitValues(() => {
      const next: Record<string, string> = {};
      people.forEach((p) => {
        next[p.id] = p.id === personId ? "100" : "0";
      });
      return next;
    });
  }

  function setPercentEven() {
    const each = (100 / people.length).toFixed(2).replace(/\.00$/, "");
    setSplitValues(() => {
      const next: Record<string, string> = {};
      people.forEach((p) => {
        next[p.id] = each;
      });
      return next;
    });
  }

  /** Switching method seeds sensible starting values so nothing is blank. */
  function chooseMethod(next: SplitMethod) {
    setMethod(next);
    if (next === "equal") return;

    setSplitValues(() => {
      const seeded: Record<string, string> = {};
      if (next === "custom") {
        const equal = allocateEqually(amountMinor ?? 0, people.length);
        people.forEach((p, i) => {
          seeded[p.id] = (equal[i] / 10 ** decimals).toFixed(decimals);
        });
      } else if (next === "percentage") {
        const each = (100 / people.length).toFixed(2).replace(/\.00$/, "");
        people.forEach((p) => {
          seeded[p.id] = each;
        });
      } else {
        people.forEach((p) => {
          seeded[p.id] = "1";
        });
      }
      return seeded;
    });
  }

  // A typed rate that will not parse is the only rate problem that blocks
  // submission. An empty rate is fine: the server fetches it at save time.
  const typedRateInvalid = isForeign && rate !== "" && convertedMinor === null;
  const rateFetchInFlight = isForeign && rateStatus === "loading";

  const canSubmit =
    !pending &&
    amountMinor !== null &&
    amountMinor > 0 &&
    split.shares !== null &&
    !typedRateInvalid &&
    !rateFetchInFlight;

  // A disabled primary action with no explanation is a dead end. Name the one
  // thing standing in the way, in the order the user would fix it.
  const blockReason: string | null =
    amountMinor === null || amountMinor <= 0
      ? "Enter an amount to continue"
      : rateFetchInFlight
        ? "Fetching today's rate…"
        : typedRateInvalid
          ? "That exchange rate is not usable"
          : split.shares === null
            ? split.error
            : null;

  return (
    <form action={formAction} onSubmit={handleSubmit} className="space-y-5">
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="client_token" value={clientToken} />
      {initial ? (
        <input type="hidden" name="expense_id" value={initial.id} />
      ) : null}
      <input type="hidden" name="category" value={category} />
      <input type="hidden" name="paid_by" value={paidBy} />
      <input type="hidden" name="split_method" value={method} />
      <input type="hidden" name="currency" value={currency} />

      {/* Amount — the first thing you touch. */}
      <div className="liquid-glass rounded-xl p-4">
        <div className="flex items-center gap-3">
          <span className="text-3xl text-gray-500">
            {CURRENCIES[currency].symbol}
          </span>
          <input
            name="amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!initial}
            placeholder="0.00"
            aria-label="Amount"
            className="w-full bg-transparent text-4xl font-light outline-none placeholder:text-gray-600"
            style={{ letterSpacing: "-0.04em" }}
          />
          {/* Many currencies now — a dropdown rather than a row of toggles. */}
          <select
            aria-label="Currency"
            value={currency}
            onChange={(e) => chooseCurrency(e.target.value as CurrencyCode)}
            className="shrink-0 rounded-lg border border-white/20 bg-white/5 px-2 py-1.5 text-sm font-medium text-white outline-none focus:border-white/50"
          >
            {CURRENCY_CODES.map((code) => (
              <option key={code} value={code} className="bg-black">
                {code} {CURRENCIES[code].symbol}
              </option>
            ))}
          </select>
        </div>

        {isForeign ? (
          <div className="mt-4 border-t border-white/10 pt-3">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="text-gray-300">
                Rate {currency} → {baseCurrency}
              </span>
              <span className="flex items-center gap-2">
                <input
                  name="exchange_rate"
                  value={rate}
                  onChange={(e) => {
                    setRate(e.target.value);
                    setRateStatus("manual");
                    setRateDate(null);
                  }}
                  inputMode="decimal"
                  placeholder={rateStatus === "loading" ? "…" : "auto"}
                  className="w-24 rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-right outline-none focus:border-white/50"
                />
                {rateStatus !== "manual" && rate !== "" ? (
                  <button
                    type="button"
                    onClick={() => void loadLiveRate(currency)}
                    aria-label="Refresh rate"
                    className="text-xs text-gray-400 underline hover:text-white"
                  >
                    refresh
                  </button>
                ) : null}
              </span>
            </label>
            <p className="mt-2 text-xs text-gray-500">
              {convertedMinor !== null
                ? `Counts as ${formatMinor(convertedMinor, baseCurrency)} towards the balance.`
                : rateStatus === "loading"
                  ? "Fetching today's rate…"
                  : "The rate is fetched automatically when you save. Type a number to set your own."}
              {rateStatus === "live" && convertedMinor !== null
                ? ` Live rate${rateDate ? ` (${rateDate})` : ""} — edit to override.`
                : ""}
              {rateStatus === "manual" && convertedMinor !== null
                ? " Your rate."
                : ""}
              {rateStatus === "failed"
                ? " Couldn't reach the rate service — we'll use your last rate when you save, marked approximate."
                : ""}
            </p>
          </div>
        ) : null}
      </div>

      <Field label="Description">
        <input
          className={inputClass}
          name="description"
          required
          maxLength={120}
          defaultValue={initial?.description ?? ""}
          placeholder="Dinner"
        />
      </Field>

      <div>
        <span className="mb-1.5 block text-sm text-gray-300">Category</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs transition-colors ${
                category === id
                  ? "bg-white text-black"
                  : "border border-white/20 text-gray-300 hover:text-white"
              }`}
            >
              <CategoryIcon category={id} size={14} />
              {CATEGORIES[id].label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm text-gray-300">Paid by</span>
        <div className="grid grid-cols-2 gap-2">
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              onClick={() => setPaidBy(person.id)}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                paidBy === person.id
                  ? "bg-white text-black"
                  : "border border-white/20 text-gray-300 hover:text-white"
              }`}
            >
              <Avatar name={person.name} color={person.color} size={20} />
              {person.name}
            </button>
          ))}
        </div>
      </div>

      {/* Split method — all four preview live. */}
      <div>
        <span className="mb-1.5 block text-sm text-gray-300">Split</span>
        <div className="grid grid-cols-3 gap-1.5">
          {SPLIT_METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => chooseMethod(m.id)}
              title={m.hint}
              className={`rounded-lg px-2 py-2 text-xs transition-colors ${
                method === m.id
                  ? "bg-white text-black"
                  : "border border-white/20 text-gray-300 hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="liquid-glass mt-2 rounded-xl p-3">
          {method === "percentage" ? (
            <div className="mb-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={setPercentEven}
                className="rounded-lg border border-white/20 px-2.5 py-1 text-xs text-gray-300 transition-colors hover:bg-white hover:text-black"
              >
                Even 50 / 50
              </button>
              {people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setPercentAllTo(person.id)}
                  className="rounded-lg border border-white/20 px-2.5 py-1 text-xs text-gray-300 transition-colors hover:bg-white hover:text-black"
                >
                  100% {person.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="space-y-2">
            {people.map((person, index) => {
              const share = split.shares?.[index] ?? null;
              return (
                <div
                  key={person.id}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="flex items-center gap-2 text-sm">
                    <Avatar name={person.name} color={person.color} size={22} />
                    {person.name}
                  </span>

                  <span className="flex items-center gap-2">
                    {method !== "equal" ? (
                      <input
                        name={`split_${person.id}`}
                        value={splitValues[person.id] ?? ""}
                        onChange={(e) =>
                          setSplitValues((prev) => ({
                            ...prev,
                            [person.id]: e.target.value,
                          }))
                        }
                        inputMode="decimal"
                        aria-label={`${person.name} ${method}`}
                        className="w-20 rounded-lg border border-white/20 bg-white/5 px-2 py-1 text-right text-sm outline-none focus:border-white/50"
                      />
                    ) : null}
                    {method === "percentage" ? (
                      <span className="text-xs text-gray-500">%</span>
                    ) : null}
                    <span
                      className={`min-w-20 text-right text-sm tabular-nums ${
                        share === null ? "text-gray-600" : "text-white"
                      }`}
                    >
                      {share === null ? "—" : formatMinor(share, currency)}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          {split.error && amount !== "" ? (
            <p className="mt-2 text-xs text-gray-400">{split.error}</p>
          ) : null}
        </div>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-gray-300">
          Date and note
        </summary>
        <div className="space-y-4 pt-3">
          <Field label="Date">
            <input
              className={inputClass}
              type="date"
              name="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Note">
            <textarea
              className={inputClass}
              name="note"
              rows={2}
              maxLength={500}
              defaultValue={initial?.note ?? ""}
              placeholder="Optional"
            />
          </Field>
        </div>
      </details>

      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {offlineError ? <ErrorNote>{offlineError}</ErrorNote> : null}

      {/* Pinned above the bottom nav: on a long form the primary action must
          never be something you have to scroll to find, or worse, something
          the nav is sitting on top of. */}
      <div
        className={`${onClose ? "sticky bottom-0" : "app-actions"} -mx-4 mt-6 border-t border-white/10 bg-black/85 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur`}
      >
        {blockReason && !pending ? (
          <p className="mb-2 text-center text-xs text-gray-400">{blockReason}</p>
        ) : null}
        <div className="flex gap-2">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="liquid-glass flex-1 rounded-lg border border-white/20 px-6 py-3 text-center font-medium text-white transition-colors hover:bg-white hover:text-black"
            >
              Cancel
            </button>
          ) : (
            <Link
              href={onCancelHref ?? "/trips"}
              className="liquid-glass flex-1 rounded-lg border border-white/20 px-6 py-3 text-center font-medium text-white transition-colors hover:bg-white hover:text-black"
            >
              Cancel
            </Link>
          )}
          <PrimaryButton
            type="submit"
            disabled={!canSubmit || submitting}
            className="flex-1"
          >
            {pending || submitting ? "Saving…" : submitLabel}
          </PrimaryButton>
        </div>
      </div>

      {children}
    </form>
  );
}
