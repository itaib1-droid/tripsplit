/**
 * Offline write queue — the pure decision logic.
 *
 * When a mutation can't reach the server, it's queued and replayed on
 * reconnect. This module holds the parts that must be correct and are easy to
 * get wrong, with no I/O so they can be unit-tested exhaustively. Persistence
 * (IndexedDB) and the replay loop live in the client hook that uses this.
 *
 * Design decisions this encodes:
 *  - The idempotency token is minted at ENQUEUE and reused on every replay, so
 *    a retry after a partial response can never create a duplicate (this is
 *    what the DB-level client_token work exists for).
 *  - An expired JWT on replay is not a failure — it means refresh then retry.
 *  - A permanently-rejected write (constraint violation, deleted trip, not a
 *    member) must NOT stall the queue or retry forever: it becomes a visible,
 *    resolvable failure while the rest of the queue drains.
 */

export type WriteKind = "expense" | "settlement";

export type QueuedWrite = {
  /** Idempotency key, generated once at enqueue time. Also the record id. */
  clientToken: string;
  kind: WriteKind;
  /** The RPC to replay and its exact arguments (already including the token). */
  rpc: "add_expense" | "add_settlement";
  args: Record<string, unknown>;
  tripId: string;
  /** For optimistic display and ordering. */
  description: string;
  enqueuedAt: number;
  attempts: number;
  status: "pending" | "failed";
  lastError?: string;
};

export type FailureClass = "transient" | "auth" | "permanent";

/** The shape of the errors we see from supabase-js / PostgREST / fetch. */
export type ReplayError = {
  code?: string;
  message?: string;
  status?: number;
} | null | undefined;

// Postgres SQLSTATE classes that never succeed on retry: 22 (data exception,
// e.g. invalid uuid/numeric) and 23 (integrity constraint violation). SQLSTATE
// codes are 5 chars and not all digits (e.g. 22P02), so match the class prefix.
const PG_PERMANENT = /^2[23][0-9A-Z]{3}$/;
const PERMANENT_MESSAGE =
  /not a member|no longer exists|does not exist|splits? total|two different people|row-level security|permission denied|base currency/i;
const AUTH_MESSAGE = /jwt|token.*expir|expir.*token|not authenticated|invalid.*claim/i;

/**
 * Decide how to treat a failed replay.
 *  - "auth"      -> the session lapsed; refresh and retry (not counted as a loss)
 *  - "permanent" -> the server will never accept this write; surface it
 *  - "transient" -> network / 5xx / rate-limit; retry with backoff
 */
export function classifyFailure(err: ReplayError): FailureClass {
  if (!err) return "transient"; // e.g. fetch threw with no body — likely offline
  const code = err.code ?? "";
  const msg = err.message ?? "";
  const status = err.status;

  if (code === "PGRST301" || status === 401 || AUTH_MESSAGE.test(msg)) {
    return "auth";
  }

  // Postgres integrity violations, RLS denial, and our own business guards
  // (raised as P0001 with a specific message) are never going to succeed.
  if (PG_PERMANENT.test(code) || code === "42501" || PERMANENT_MESSAGE.test(msg)) {
    return "permanent";
  }
  // Other explicit 4xx (bad request) are permanent; 408/429 are not.
  if (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 401 &&
    status !== 408 &&
    status !== 429
  ) {
    return "permanent";
  }

  return "transient";
}

/** After how many transient attempts we stop retrying and mark it failed. */
export const MAX_TRANSIENT_ATTEMPTS = 8;

export type NextAction =
  | { action: "retry"; backoffMs: number }
  | { action: "refresh-retry" }
  | { action: "fail" };

/**
 * Given a write and the class of its latest failure, decide what to do next.
 * `attempts` is how many times it has ALREADY been tried.
 */
export function decideNext(write: QueuedWrite, failure: FailureClass): NextAction {
  if (failure === "permanent") return { action: "fail" };
  if (failure === "auth") return { action: "refresh-retry" };
  if (write.attempts + 1 >= MAX_TRANSIENT_ATTEMPTS) return { action: "fail" };
  return { action: "retry", backoffMs: backoffMs(write.attempts) };
}

/**
 * Exponential backoff with a cap, deterministic (no jitter) so it's testable.
 * attempt 0 -> 1s, 1 -> 2s, 2 -> 4s … capped at 60s.
 */
export function backoffMs(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 60_000);
}
