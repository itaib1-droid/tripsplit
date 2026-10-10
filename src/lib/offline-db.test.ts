import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { allWrites, clearWrites, putWrite, removeWrite } from "./offline-db";
import type { QueuedWrite } from "./offline-queue";

const mk = (token: string, enqueuedAt: number): QueuedWrite => ({
  clientToken: token,
  kind: "expense",
  rpc: "add_expense",
  args: { p_client_token: token },
  tripId: "trip1",
  description: "Taxi " + token,
  enqueuedAt,
  attempts: 0,
  status: "pending",
});

beforeEach(async () => {
  await clearWrites();
});

describe("offline-db (IndexedDB queue store)", () => {
  it("persists and lists writes oldest-first regardless of insert order", async () => {
    await putWrite(mk("b", 2000));
    await putWrite(mk("a", 1000));
    await putWrite(mk("c", 3000));
    const list = await allWrites();
    expect(list.map((w) => w.clientToken)).toEqual(["a", "b", "c"]);
  });

  it("re-putting the same clientToken replaces, never duplicates", async () => {
    await putWrite(mk("a", 1000));
    await putWrite(mk("a", 1000)); // same token again (idempotent enqueue)
    const list = await allWrites();
    expect(list).toHaveLength(1);
  });

  it("updates a write in place (e.g. marking it failed)", async () => {
    await putWrite(mk("a", 1000));
    const [w] = await allWrites();
    await putWrite({ ...w, status: "failed", attempts: 8, lastError: "boom" });
    const [after] = await allWrites();
    expect(after.status).toBe("failed");
    expect(after.attempts).toBe(8);
    expect(after.lastError).toBe("boom");
  });

  it("removes a write by token and leaves the rest", async () => {
    await putWrite(mk("a", 1000));
    await putWrite(mk("b", 2000));
    await removeWrite("a");
    const list = await allWrites();
    expect(list.map((w) => w.clientToken)).toEqual(["b"]);
  });

  it("reads back across a fresh connection (survives 'reload')", async () => {
    await putWrite(mk("a", 1000));
    // allWrites opens a brand-new connection each call — same durable store.
    expect((await allWrites()).map((w) => w.clientToken)).toEqual(["a"]);
  });
});
