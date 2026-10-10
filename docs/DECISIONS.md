# Decisions and deviations

Everything here is either a question the spec left open, or a place the build
departs from the letter of the spec. Nothing on this list was decided silently.

---

## Confirmed with the product owner before building

### 1. Cross-currency split rounding

An expense's splits are stored in the **expense's** currency, but the balance is
stated in the trip's **base** currency. Converting each person's share
independently rounds twice and can drift a minor unit away from the expense
total.

**Decision:** treat the expense's stored `converted_amount_minor` as the truth
and allocate it across people in proportion to their stored `share_minor`, using
largest-remainder. Converted shares therefore sum to the converted total
*exactly*, always. No schema change, nothing derived is stored.

Implemented in `expenseBaseShares()` in `src/lib/balance.ts`; covered by
`src/lib/balance.test.ts`, including a 300-trip randomised invariant check.

### 2. Settlement currency

`settlements` carries a `currency` column but no exchange rate, while balances
live in the base currency.

**Decision:** settlements are recorded in the trip's base currency only. Exact
by construction, no second rate to keep straight. Enforced by the
`enforce_settlement_integrity` trigger, and `computeBalance` throws rather than
miscount a settlement in another currency.

### 3. Statistics screen

Section 5 puts **Statistics** in the bottom nav; Section 4's MVP list does not
include it.

**Decision:** not built. The nav is Home | Expenses | Settings. Settings *is*
built, because MVP items 1, 5 and 8 need it (trip name, base currency, invite
status, log out, change password).

---

## Judgement calls made during the build

### Base currency freezes once money exists

Every expense stores a `converted_amount_minor` computed against the base
currency at entry time. Changing the base afterwards would silently invalidate
all of them. Section 5 lists base currency as a Settings field, so it stays
editable — but only while the trip has no expenses or settlements. Enforced by
the `guard_base_currency_change` trigger and reflected in the UI with an
explanation.

### All writes go through Postgres functions

An expense and its splits must be written in one transaction, or the deferred
"splits sum to the expense" constraint cannot hold — two separate PostgREST
calls are two separate transactions. So `add_expense`, `update_expense`,
`delete_expense`, `add_settlement`, `create_trip`, `create_invite` and
`accept_invite` are `SECURITY DEFINER` functions that re-check membership
themselves. Reads stay direct, under RLS, which is what Realtime needs.

### Split maths runs on the server

The client previews the split live as you type, but the form submits the **raw**
inputs. The server recomputes the minor units with the same pure modules, so
client-computed money is never trusted. The database then re-checks the total.

### Two schema additions

- `expenses.split_method` — Section 5 requires each row to display its split
  method, and that is not recoverable from the stored shares (a 50/50 "custom"
  is indistinguishable from "equal").
- `currencies.decimals` — needed to format minor units correctly and to extend
  to 0- or 3-decimal currencies later.

### One trip per person

"Multiple trips" is explicitly Phase 2, so `create_trip` and `accept_invite`
refuse if you are already on a trip, with a clear message. Lifting this is a
schema-free change to those two functions plus a trip picker.

### Invites are links, not emails

No email provider is configured, so `create_invite` returns a token and the app
shows a copyable `/join/<token>` link. The token authorises joining; the
two-member cap is enforced in the database either way. Anyone holding the link
can join — matching "Person 2 signs up using that invite link" — rather than
requiring the email to match.

### Activity log is written by triggers

Not by the client. A change cannot happen without being logged, and both people
see identical history. `activity_log.created_at` uses `clock_timestamp()` so two
entries written in one transaction still order correctly.

### Service worker caches assets only

Pages always go to the network. This is one couple's financial data, and a
stale balance is worse than no balance. Offline support is Phase 2 and belongs
in `public/sw.js` when it lands.

### Tailwind v4 has no JS config

The spec's `tailwind.config.js` `fontFamily` extension is expressed as
`--font-sans` in the `@theme` block in `src/app/globals.css`. Same effect:
`font-sans` resolves to Inter.

### `index.html` → root layout

The spec's Inter `<link>` tags go in `src/app/layout.tsx`'s `<head>`, since an
App Router project has no `index.html`. The tags themselves are unchanged.

### Budget is not exposed

`trips.budget_minor` exists and `updateTripSettings` handles it, but the budget
progress bar from Section 5 is not in the Section 4 MVP list, so there is no
field for it on Settings. The action only touches the column when the form
actually sends it, so nothing can clear a budget set elsewhere. Enabling it is
one input.

---

## Known placeholders

1. `public/hero.mp4` — not in the repo. Drop a rights-cleared travel clip there.
2. Hero headline, subheading and tag copy in `src/components/Hero.tsx` — the
   spec's placeholder wording. Swap the strings, keep the classes and timings.

---

## Post-MVP changes (requested by the owner after the MVP was accepted)

These deliberately depart from the frozen MVP scope, at the owner's explicit
request.

### Automatic exchange rates (was Phase 2)

Section 4 deferred automatic rate lookup to Phase 2 ("MVP: manual/configurable
rate only"). The owner asked for it now. On saving a foreign-currency expense
the rate is resolved server-side in this order: an explicit rate the user
typed (exact) → today's live rate from Frankfurter, frankfurter.dev, an ECB
feed needing no API key (exact) → the last rate used for that currency on this
trip, stored and shown as **approximate**. Only if all three are unavailable is
the user asked to type one. `expenses.rate_approximate` (migration 0009)
records which happened; the converted amount is still computed once at save and
never silently recomputed. The browser previews the rate through a same-origin,
auth-gated `/api/fx-rate` proxy, because Frankfurter sends no CORS header.

### "Shares" split method removed

The owner asked to keep only equal / custom / percentage. "shares" is gone from
the selector. The `SplitMethod` type and `computeSplit` still handle it so any
legacy row keeps rendering, and editing such a row reconstructs it as custom
amounts. Editing a percentage split now rebuilds the percentages with
largest-remainder (they had been mis-filled with money amounts before).

### Filtered total in Expense history

With any filter active, the Expenses screen now shows the summed total of the
filtered set (converted to base currency) above the list. Correct across any
combination of filters, since it sums exactly the rows the query returned.

### Any currency, live rate to the base (post-MVP, owner request)

The MVP shipped ILS + USD. The owner asked for any currency with a live rate to
the shekel. All 30 currencies Frankfurter (ECB) publishes are now available
(migration 0010); each has a live rate to every other, so a trip can be tracked
in and settle to whichever the couple pick — IDR included, for Bali.

This surfaced and fixed a latent bug: `convertMinor` assumed source and target
shared the same number of decimal places. That held while only ILS/USD (both
2-decimal) existed, but a 0-decimal currency (IDR, JPY, KRW, ISK, HUF)
converting to a 2-decimal one would have been 100x off. Conversion now scales by
10^(targetDecimals − sourceDecimals) on BigInt and is covered by cross-decimal
tests. `decimals` is the practical minor-unit count (0 for whole-unit money), so
those currencies neither ask for nor show cents.

### Offline write queue, and its warm-page boundary

Adding an expense works offline: the submission is built client-side and queued
in IndexedDB (keyed by the idempotency `client_token`), then replayed through
the browser Supabase client on reconnect. Reconnect is detected with a real
`/api/health` probe, not `navigator.onLine` (which reports online on a captive
portal or a dead link); the `online` event is only a hint to probe. A replay
that hits an expired JWT refreshes the session and retries; a permanently
rejected write (constraint violation, deleted trip) becomes a visible,
resolvable failure and never blocks the rest of the queue. Foreign-currency
expenses offline use the rate cached when the form last fetched it, stored with
`rate_approximate = true` — the rate shown offline is the rate that gets saved.

**Boundary — this needs a WARM page.** The add-expense form is a client overlay
on a page that is already loaded, which is what lets it open and submit with no
network. A **cold start or a refresh while offline still shows `offline.html`**,
because the service worker caches assets only and deliberately does not cache
pages — a stale balance is worse than none (see the service-worker note above).
So offline-add covers "the app is open, signal drops, let me add the taxi", not
"open the app fresh with no connection." It is not "works fully offline."

**Add goes through the queue even when online.** To let the form live in an
overlay (no navigation to open or close), a new expense always enqueues and the
queue flushes immediately when online, instead of posting to the `addExpense`
server action. The database still enforces every invariant (integrity triggers,
RLS, idempotent `client_token`), and the client runs the same split/validation
and FX maths, so correctness is unchanged; what moves off the server for a new
expense is the Zod shape-gate and the save-time rate re-fetch, both of which the
DB constraints and the cached/fetched rate already cover. Editing an existing
expense still uses the server action and is blocked while offline.
