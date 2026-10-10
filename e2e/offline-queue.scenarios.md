# Offline write queue — E2E scenarios (the contract)

Written **before** implementation, on purpose: these describe what must work,
so the code is shaped around the behaviour and not the other way round. `#6`
is not "done" until `e2e/offline.spec.ts` implements these and passes (locally,
or in CI if Docker is flaky — CI is verification, not iteration).

The unit tests in `src/lib/offline-queue.test.ts` prove the decision logic
(classify / retry / backoff). They prove almost nothing about the seams below;
that is exactly what these E2E scenarios exist to cover.

## Design decisions these encode

1. **FX while offline.** Trip currency rates are cached when the trip loads.
   Offline, an expense in a non-base currency uses the cached rate, stored with
   `rate_approximate = true` (provenance is honest). The rate shown while
   offline is the rate that gets persisted on sync — never re-resolved to a
   different number.
2. **Idempotency token at enqueue.** The `client_token` is minted when the user
   submits (enqueue), stored on the queued item, and reused on every replay.
   The DB's `ON CONFLICT (client_token)` makes replay-after-partial-response a
   no-op, so a write can never duplicate.
3. **Auth expiry on replay → refresh then retry**, never a silent drop.
4. **Poison items** (permanent rejection: constraint violation, deleted trip,
   not-a-member) surface as a visible, resolvable failure and never block the
   rest of the queue or retry forever.
5. **Reconnect detection** triggers the flush off a **real request to
   `/api/health`** — `navigator.onLine` and the `online` event are hints only
   (they report `true` on a captive portal or a dead link). The banner's
   `navigator.onLine` state is for the banner; the flush gets its own probe.
6. **iOS:** the foreground on-reconnect flush is the primary mechanism;
   Background Sync is a bonus where available, never relied upon.

## Scenarios

Simulated with Playwright `context.setOffline(true|false)` and, where noted,
direct manipulation of the stored Supabase session.

### S1 — syncs exactly once (no duplicate against the token)
- **Given** Daniel on the Bali trip, **and** the device goes offline.
- **When** he adds an expense "Offline taxi 100", **then** reconnects.
- **Then** an optimistic row appears immediately with a "pending sync" mark;
  after reconnect the flush runs once the `/api/health` probe succeeds; the row
  becomes synced; and the database holds **exactly one** expense with that
  `client_token` — even though the queue may attempt the replay more than once.

### S2 — two expenses queued offline both sync, in order
- **Given** offline. **When** "Expense A" then "Expense B" are added. **Then**
  on reconnect both sync, and their enqueue order is preserved.

### S3 — replay after the JWT expired refreshes and succeeds
- **Given** a queued write **and** an access token that has expired (forced by
  a short `auth.jwt_expiry` in the test stack, or by overwriting the stored
  token with an expired one before reconnect).
- **When** the flush replays it. **Then** the client refreshes the session and
  the write succeeds. It must **not** fail silently or get marked poison.

### S4 — a poison item surfaces and does not block the queue
- **Given** two queued writes: one valid, one that the server will permanently
  reject (e.g. its trip was deleted from another session, or a payload that
  violates a DB constraint).
- **When** the flush runs. **Then** the valid write syncs, and the poison write
  shows a visible, resolvable failure (retry / discard) with a human reason —
  the queue drains past it rather than stalling or retrying forever.

### S5 — the queue survives a tab refresh while offline
- **Given** offline with one queued expense. **When** the tab is reloaded
  (still offline). **Then** the queued expense is still present and pending
  (persisted in IndexedDB); on reconnect it syncs.

### S6 — FX: the rate shown offline is the rate that is saved, flagged cached
- **Given** offline, on the ILS Bali trip. **When** a USD expense is added.
  **Then** the preview converts with the **cached** rate and marks it cached;
  on reconnect the persisted expense carries that same rate with
  `rate_approximate = true`.

## Out of scope (for now)
- Editing or deleting an expense while offline (only *adding* expenses and
  settlements is queued). Edits/deletes offline are disabled with a clear
  message until a later iteration.
