import { describe, expect, it } from "vitest";
import {
  backoffMs,
  classifyFailure,
  decideNext,
  MAX_TRANSIENT_ATTEMPTS,
  type QueuedWrite,
} from "./offline-queue";

const write = (over: Partial<QueuedWrite> = {}): QueuedWrite => ({
  clientToken: "tok",
  kind: "expense",
  rpc: "add_expense",
  args: {},
  tripId: "t1",
  description: "Taxi",
  enqueuedAt: 0,
  attempts: 0,
  status: "pending",
  ...over,
});

describe("classifyFailure", () => {
  it("treats a bodyless/network error as transient (likely still offline)", () => {
    expect(classifyFailure(null)).toBe("transient");
    expect(classifyFailure(undefined)).toBe("transient");
    expect(classifyFailure({ message: "Failed to fetch" })).toBe("transient");
  });

  it("treats 5xx and rate-limiting as transient", () => {
    expect(classifyFailure({ status: 503 })).toBe("transient");
    expect(classifyFailure({ status: 429 })).toBe("transient");
    expect(classifyFailure({ status: 408 })).toBe("transient");
  });

  it("treats an expired/invalid JWT as auth (refresh then retry)", () => {
    expect(classifyFailure({ code: "PGRST301" })).toBe("auth");
    expect(classifyFailure({ status: 401 })).toBe("auth");
    expect(classifyFailure({ message: "JWT expired" })).toBe("auth");
    expect(classifyFailure({ message: "token is expired by 5s" })).toBe("auth");
  });

  it("treats integrity, RLS and business-rule rejections as permanent", () => {
    expect(classifyFailure({ code: "23514" })).toBe("permanent"); // check violation
    expect(classifyFailure({ code: "23503" })).toBe("permanent"); // fk violation
    expect(classifyFailure({ code: "22P02" })).toBe("permanent"); // invalid uuid/data
    expect(classifyFailure({ code: "42501" })).toBe("permanent"); // insufficient priv
    expect(classifyFailure({ message: "You are not a member of this trip" })).toBe("permanent");
    expect(classifyFailure({ message: "Splits total 90.00 but the expense is 100.00" })).toBe("permanent");
    expect(classifyFailure({ message: "A settlement needs two different people." })).toBe("permanent");
    expect(classifyFailure({ status: 400 })).toBe("permanent");
  });

  it("does not misclassify auth 401 as a permanent 4xx", () => {
    expect(classifyFailure({ status: 401 })).toBe("auth");
  });
});

describe("decideNext", () => {
  it("fails permanently-rejected writes immediately (no head-of-line block)", () => {
    expect(decideNext(write(), "permanent")).toEqual({ action: "fail" });
  });

  it("refresh-retries on auth failures without counting a loss", () => {
    expect(decideNext(write({ attempts: 3 }), "auth")).toEqual({
      action: "refresh-retry",
    });
  });

  it("retries transient failures with backoff until the cap, then fails", () => {
    expect(decideNext(write({ attempts: 0 }), "transient")).toEqual({
      action: "retry",
      backoffMs: 1000,
    });
    expect(decideNext(write({ attempts: 2 }), "transient")).toEqual({
      action: "retry",
      backoffMs: 4000,
    });
    // On the last allowed attempt it gives up rather than retrying forever.
    expect(
      decideNext(write({ attempts: MAX_TRANSIENT_ATTEMPTS - 1 }), "transient"),
    ).toEqual({ action: "fail" });
  });
});

describe("backoffMs", () => {
  it("is exponential and capped at 60s", () => {
    expect(backoffMs(0)).toBe(1000);
    expect(backoffMs(1)).toBe(2000);
    expect(backoffMs(5)).toBe(32000);
    expect(backoffMs(6)).toBe(60000); // 64000 capped
    expect(backoffMs(20)).toBe(60000);
  });
});
