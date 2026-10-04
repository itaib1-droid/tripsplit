/**
 * Dependency-free observability seam.
 *
 * Emits one JSON line per event so Vercel's log drain (or any aggregator) can
 * parse it, and gives us a SINGLE place to later forward to Sentry/Logtail
 * without touching call sites. Keep call-site fields non-sensitive; this layer
 * still redacts obvious secrets and truncates long values as a backstop.
 */
type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const SECRET_KEY = /pass(word)?|token|secret|key|authorization|cookie/i;
const MAX_LEN = 500;

function sanitize(fields: Fields): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    if (SECRET_KEY.test(k)) {
      out[k] = "[redacted]";
    } else if (typeof v === "string" && v.length > MAX_LEN) {
      out[k] = v.slice(0, MAX_LEN) + "…";
    } else {
      out[k] = v;
    }
  }
  return out;
}

function emit(level: Level, event: string, fields: Fields): void {
  let line: string;
  try {
    line = JSON.stringify({
      t: new Date().toISOString(),
      level,
      event,
      ...sanitize(fields),
    });
  } catch {
    line = `{"level":"${level}","event":"${event}","note":"unserialisable fields"}`;
  }
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line);
}

/** A notable, non-error event (e.g. a slow path taken, a fallback used). */
export function logEvent(event: string, fields: Fields = {}): void {
  emit("info", event, fields);
}

/** A caught failure. Extracts message/code/digest from common error shapes. */
export function reportError(event: string, error: unknown, fields: Fields = {}): void {
  const e = (error ?? {}) as { message?: string; code?: string; digest?: string };
  emit("error", event, {
    ...fields,
    message: e.message ?? String(error),
    code: e.code,
    digest: e.digest,
  });
}
