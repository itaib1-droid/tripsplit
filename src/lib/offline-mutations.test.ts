import { describe, expect, it } from "vitest";
import {
  buildExpenseWrite,
  buildSettlementWrite,
  type ExpenseWriteInput,
} from "./offline-mutations";

const members = [{ id: "a" }, { id: "b" }];

const base = (over: Partial<ExpenseWriteInput> = {}): ExpenseWriteInput => ({
  tripId: "trip1",
  baseCurrency: "ILS",
  members,
  description: "Taxi",
  category: "transport",
  currency: "ILS",
  paidBy: "a",
  method: "equal",
  date: "2026-10-01",
  note: "",
  amount: "100",
  splitValues: {},
  clientToken: "tok-123",
  cachedRate: null,
  ...over,
});

describe("buildExpenseWrite", () => {
  it("builds a base-currency expense with splits that sum to the amount", () => {
    const r = buildExpenseWrite(base());
    expect("write" in r).toBe(true);
    if (!("write" in r)) return;
    const a = r.write.args;
    expect(a.p_amount_minor).toBe(10000);
    expect(a.p_client_token).toBe("tok-123");
    expect(a.p_exchange_rate).toBeNull();
    const splits = a.p_splits as { person_id: string; share_minor: number }[];
    expect(splits.map((s) => s.share_minor).reduce((x, y) => x + y, 0)).toBe(10000);
  });

  it("uses the cached rate for a foreign currency and flags it approximate", () => {
    const r = buildExpenseWrite(
      base({
        currency: "USD",
        amount: "10",
        cachedRate: { rate: "3.72", date: "2026-10-01", cachedAt: 1 },
      }),
    );
    expect("write" in r).toBe(true);
    if (!("write" in r)) return;
    const a = r.write.args;
    expect(a.p_exchange_rate).toBe("3.72");
    expect(a.p_rate_approximate).toBe(true);
    // 10 USD * 3.72 = 37.20 ILS -> 3720 minor
    expect(a.p_converted_amount_minor).toBe(3720);
  });

  it("refuses a foreign-currency expense with no cached rate", () => {
    const r = buildExpenseWrite(base({ currency: "USD", amount: "10", cachedRate: null }));
    expect("error" in r).toBe(true);
  });

  it("rejects a non-positive amount", () => {
    expect("error" in buildExpenseWrite(base({ amount: "0" }))).toBe(true);
    expect("error" in buildExpenseWrite(base({ amount: "abc" }))).toBe(true);
  });

  it("rejects a custom split that does not sum to the total", () => {
    const r = buildExpenseWrite(
      base({ method: "custom", splitValues: { a: "60", b: "30" } }), // 90 != 100
    );
    expect("error" in r).toBe(true);
  });
});

describe("buildSettlementWrite", () => {
  it("builds a base-currency settlement with the token in args", () => {
    const r = buildSettlementWrite({
      tripId: "trip1",
      baseCurrency: "ILS",
      fromPerson: "b",
      toPerson: "a",
      method: "cash",
      date: "2026-10-01",
      amount: "50",
      clientToken: "s-1",
    });
    expect("write" in r).toBe(true);
    if (!("write" in r)) return;
    expect(r.write.args.p_amount_minor).toBe(5000);
    expect(r.write.args.p_client_token).toBe("s-1");
  });

  it("rejects paying yourself", () => {
    const r = buildSettlementWrite({
      tripId: "trip1",
      baseCurrency: "ILS",
      fromPerson: "a",
      toPerson: "a",
      method: "cash",
      date: "2026-10-01",
      amount: "50",
      clientToken: "s-2",
    });
    expect("error" in r).toBe(true);
  });
});
