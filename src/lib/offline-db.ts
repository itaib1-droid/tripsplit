/**
 * Durable storage for the offline write queue, in IndexedDB so it survives a
 * tab refresh or the app being closed while offline (scenario S5). Keyed by
 * clientToken (the idempotency token), so re-enqueuing the same submission is a
 * no-op rather than a duplicate.
 *
 * A thin promise wrapper over the callback-based IDB API; no dependency.
 */
import type { QueuedWrite } from "./offline-queue";

const DB_NAME = "tripsplit";
const STORE = "write_queue";
const VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "clientToken" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
        t.oncomplete = () => db.close();
      }),
  );
}

/** Insert or replace a write (replace keeps idempotency on re-enqueue). */
export async function putWrite(write: QueuedWrite): Promise<void> {
  await run("readwrite", (s) => s.put(write));
}

export async function removeWrite(clientToken: string): Promise<void> {
  await run("readwrite", (s) => s.delete(clientToken));
}

/** All queued writes, oldest first — the order they must replay in (S2). */
export async function allWrites(): Promise<QueuedWrite[]> {
  const all = await run<QueuedWrite[]>("readonly", (s) => s.getAll());
  return (all ?? []).sort((a, b) => a.enqueuedAt - b.enqueuedAt);
}

export async function clearWrites(): Promise<void> {
  await run("readwrite", (s) => s.clear());
}
