import { describe, expect, it } from "vitest";
import {
  computeBalance,
  describeBalance,
  expenseBaseShares,
  type BalanceExpense,
  type BalanceSettlement,
} from "./balance";
import { formatMinor } from "./money";

const MAYA = "maya";
const DANIEL = "daniel";
const PEOPLE = [MAYA, DANIEL];

function expense(
  over: Partial<BalanceExpense> & Pick<BalanceExpense, "id" | "amountMinor" | "paidBy">,
): BalanceExpense {
  return {
    currency: "USD",
    convertedAmountMinor: null,
    splits: [
      { personId: MAYA, shareMinor: Math.floor(over.amountMinor / 2) },
      { personId: DANIEL, shareMinor: over.amountMinor - Math.floor(over.amountMinor / 2) },
    ],
    ...over,
  };
}

describe("computeBalance — the basics", () => {
  it("reports an empty trip as settled", () => {
    const r = computeBalance(PEOPLE, [], [], "USD");
    expect(r.settled).toBe(true);
    expect(r.amountMinor).toBe(0);
    expect(r.totalSpentMinor).toBe(0);
    expect(r.expenseCount).toBe(0);
  });

  it("says who owes whom after one expense", () => {
    const r = computeBalance(
      PEOPLE,
      [expense({ id: "e1", amountMinor: 8000, paidBy: DANIEL })],
      [],
      "USD",
    );
    expect(r.settled).toBe(false);
    expect(r.creditorId).toBe(DANIEL);
    expect(r.debtorId).toBe(MAYA);
    expect(r.amountMinor).toBe(4000);
    expect(r.totalSpentMinor).toBe(8000);
  });

  it("nets out when both people pay the same", () => {
    const r = computeBalance(
      PEOPLE,
      [
        expense({ id: "e1", amountMinor: 5000, paidBy: DANIEL }),
        expense({ id: "e2", amountMinor: 5000, paidBy: MAYA }),
      ],
      [],
      "USD",
    );
    expect(r.settled).toBe(true);
    expect(r.amountMinor).toBe(0);
  });

  it("keeps the two nets mirror images, always", () => {
    const r = computeBalance(
      PEOPLE,
      [
        expense({ id: "e1", amountMinor: 8001, paidBy: DANIEL }),
        expense({ id: "e2", amountMinor: 333, paidBy: MAYA }),
        expense({ id: "e3", amountMinor: 7, paidBy: MAYA }),
      ],
      [],
      "USD",
    );
    expect(r.perPerson[MAYA].netMinor + r.perPerson[DANIEL].netMinor).toBe(0);
  });
});

describe("computeBalance — cross-currency", () => {
  it("uses the stored converted amount, not the original", () => {
    // $80 dinner on an ILS trip, rate 3.7 -> ₪296
    const e: BalanceExpense = {
      id: "e1",
      currency: "USD",
      amountMinor: 8000,
      convertedAmountMinor: 29600,
      paidBy: DANIEL,
      splits: [
        { personId: MAYA, shareMinor: 4000 },
        { personId: DANIEL, shareMinor: 4000 },
      ],
    };
    const r = computeBalance(PEOPLE, [e], [], "ILS");
    expect(r.totalSpentMinor).toBe(29600);
    expect(r.amountMinor).toBe(14800);
    expect(r.creditorId).toBe(DANIEL);
  });

  it("converted shares always sum to the converted total exactly", () => {
    // An odd converted total across an uneven split is where naive
    // per-share conversion drifts. It must not here.
    const e: BalanceExpense = {
      id: "e1",
      currency: "USD",
      amountMinor: 10000,
      convertedAmountMinor: 36999, // ₪369.99
      paidBy: MAYA,
      splits: [
        { personId: MAYA, shareMinor: 3333 },
        { personId: DANIEL, shareMinor: 6667 },
      ],
    };
    const shares = expenseBaseShares(e, "ILS");
    expect(shares.reduce((a, b) => a + b, 0)).toBe(36999);

    const r = computeBalance(PEOPLE, [e], [], "ILS");
    expect(r.perPerson[MAYA].owedMinor + r.perPerson[DANIEL].owedMinor).toBe(36999);
    expect(r.perPerson[MAYA].netMinor + r.perPerson[DANIEL].netMinor).toBe(0);
  });

  it("refuses to guess when a foreign expense has no converted amount", () => {
    const e: BalanceExpense = {
      id: "e1",
      currency: "USD",
      amountMinor: 8000,
      convertedAmountMinor: null,
      paidBy: DANIEL,
      splits: [
        { personId: MAYA, shareMinor: 4000 },
        { personId: DANIEL, shareMinor: 4000 },
      ],
    };
    expect(() => computeBalance(PEOPLE, [e], [], "ILS")).toThrow(
      /no converted amount/,
    );
  });

  it("mixes base and foreign expenses in one balance", () => {
    const expenses: BalanceExpense[] = [
      {
        id: "e1",
        currency: "ILS",
        amountMinor: 20000,
        convertedAmountMinor: null,
        paidBy: MAYA,
        splits: [
          { personId: MAYA, shareMinor: 10000 },
          { personId: DANIEL, shareMinor: 10000 },
        ],
      },
      {
        id: "e2",
        currency: "USD",
        amountMinor: 5000,
        convertedAmountMinor: 18500,
        paidBy: DANIEL,
        splits: [
          { personId: MAYA, shareMinor: 2500 },
          { personId: DANIEL, shareMinor: 2500 },
        ],
      },
    ];
    const r = computeBalance(PEOPLE, expenses, [], "ILS");
    expect(r.totalSpentMinor).toBe(38500);
    // Maya paid 200, owes 192.50 -> she is owed 7.50
    expect(r.creditorId).toBe(MAYA);
    expect(r.amountMinor).toBe(750);
  });
});

describe("computeBalance — settlements", () => {
  const owed = [expense({ id: "e1", amountMinor: 8000, paidBy: DANIEL })];

  it("returns the balance to zero when settled in full", () => {
    const s: BalanceSettlement[] = [
      {
        id: "s1",
        fromPerson: MAYA,
        toPerson: DANIEL,
        amountMinor: 4000,
        currency: "USD",
      },
    ];
    const r = computeBalance(PEOPLE, owed, s, "USD");
    expect(r.settled).toBe(true);
    expect(r.amountMinor).toBe(0);
    // The expense history is untouched — only the balance moved.
    expect(r.totalSpentMinor).toBe(8000);
    expect(r.expenseCount).toBe(1);
  });

  it("leaves the remainder outstanding on a partial settlement", () => {
    const s: BalanceSettlement[] = [
      {
        id: "s1",
        fromPerson: MAYA,
        toPerson: DANIEL,
        amountMinor: 1500,
        currency: "USD",
      },
    ];
    const r = computeBalance(PEOPLE, owed, s, "USD");
    expect(r.debtorId).toBe(MAYA);
    expect(r.amountMinor).toBe(2500);
  });

  it("flips the direction on an overpayment", () => {
    const s: BalanceSettlement[] = [
      {
        id: "s1",
        fromPerson: MAYA,
        toPerson: DANIEL,
        amountMinor: 5000,
        currency: "USD",
      },
    ];
    const r = computeBalance(PEOPLE, owed, s, "USD");
    expect(r.debtorId).toBe(DANIEL);
    expect(r.amountMinor).toBe(1000);
  });

  it("rejects a settlement in the wrong currency instead of miscounting it", () => {
    const ilsExpense: BalanceExpense = {
      id: "e1",
      currency: "ILS",
      amountMinor: 8000,
      convertedAmountMinor: null,
      paidBy: DANIEL,
      splits: [
        { personId: MAYA, shareMinor: 4000 },
        { personId: DANIEL, shareMinor: 4000 },
      ],
    };
    const s: BalanceSettlement[] = [
      {
        id: "s1",
        fromPerson: MAYA,
        toPerson: DANIEL,
        amountMinor: 4000,
        currency: "USD",
      },
    ];
    expect(() => computeBalance(PEOPLE, [ilsExpense], s, "ILS")).toThrow(
      /base currency/,
    );
  });
});

describe("computeBalance — recompute after edits", () => {
  const base = [
    expense({ id: "e1", amountMinor: 4500, paidBy: MAYA }),
    expense({ id: "e2", amountMinor: 8000, paidBy: DANIEL }),
  ];

  it("an edit gives the same answer as a fresh computation", () => {
    const edited = base.map((e) =>
      e.id === "e1" ? expense({ id: "e1", amountMinor: 5000, paidBy: MAYA }) : e,
    );
    const afterEdit = computeBalance(PEOPLE, edited, [], "USD");
    const fromScratch = computeBalance(
      PEOPLE,
      [
        expense({ id: "e1", amountMinor: 5000, paidBy: MAYA }),
        expense({ id: "e2", amountMinor: 8000, paidBy: DANIEL }),
      ],
      [],
      "USD",
    );
    expect(afterEdit).toEqual(fromScratch);
  });

  it("a delete leaves nothing behind", () => {
    const afterDelete = computeBalance(PEOPLE, [base[1]], [], "USD");
    expect(afterDelete.totalSpentMinor).toBe(8000);
    expect(afterDelete.amountMinor).toBe(4000);
    expect(afterDelete.creditorId).toBe(DANIEL);
  });

  it("recomputes total spent, who-owes-whom and the settle amount after a delete", () => {
    // Three expenses; then delete the middle one. Every figure the UI shows —
    // total spent, per-person paid/owed, the balance statement and the amount
    // Settle Up prefills (= balance.amountMinor) — must reflect only the two
    // that remain, as if the deleted one had never existed.
    const three = [
      expense({ id: "e1", amountMinor: 6000, paidBy: DANIEL }), // Daniel paid
      expense({ id: "e2", amountMinor: 4000, paidBy: MAYA }),   // <- deleted
      expense({ id: "e3", amountMinor: 2000, paidBy: DANIEL }), // Daniel paid
    ];

    const afterDelete = computeBalance(
      PEOPLE,
      three.filter((e) => e.id !== "e2"),
      [],
      "USD",
    );
    const fromScratch = computeBalance(
      PEOPLE,
      [
        expense({ id: "e1", amountMinor: 6000, paidBy: DANIEL }),
        expense({ id: "e3", amountMinor: 2000, paidBy: DANIEL }),
      ],
      [],
      "USD",
    );

    // Identical to never having had e2 at all.
    expect(afterDelete).toEqual(fromScratch);

    // Concrete figures: Daniel paid 80, each owes 40 -> Maya owes Daniel 40.
    expect(afterDelete.totalSpentMinor).toBe(8000);
    expect(afterDelete.perPerson[DANIEL].paidMinor).toBe(8000);
    expect(afterDelete.perPerson[MAYA].paidMinor).toBe(0);
    expect(afterDelete.perPerson[DANIEL].owedMinor).toBe(4000);
    expect(afterDelete.perPerson[MAYA].owedMinor).toBe(4000);
    expect(afterDelete.creditorId).toBe(DANIEL);
    expect(afterDelete.debtorId).toBe(MAYA);
    // The amount Settle Up prefills is exactly this.
    expect(afterDelete.amountMinor).toBe(4000);
  });

  it("returns to fully settled when the only expense is deleted", () => {
    const afterDelete = computeBalance(PEOPLE, [], [], "USD");
    expect(afterDelete.settled).toBe(true);
    expect(afterDelete.totalSpentMinor).toBe(0);
    expect(afterDelete.amountMinor).toBe(0);
  });
});

describe("balance invariants hold over random trips", () => {
  it("nets always cancel and shares always sum to the total", () => {
    let seed = 42;
    const rand = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };

    for (let trip = 0; trip < 300; trip++) {
      const expenses: BalanceExpense[] = [];
      const count = rand(12) + 1;

      for (let i = 0; i < count; i++) {
        const amount = rand(500000) + 1;
        const foreign = rand(2) === 0;
        const mayaShare = rand(amount + 1);
        expenses.push({
          id: `e${i}`,
          currency: foreign ? "USD" : "ILS",
          amountMinor: amount,
          convertedAmountMinor: foreign ? rand(2000000) + 1 : null,
          paidBy: rand(2) === 0 ? MAYA : DANIEL,
          splits: [
            { personId: MAYA, shareMinor: mayaShare },
            { personId: DANIEL, shareMinor: amount - mayaShare },
          ],
        });
      }

      const settlements: BalanceSettlement[] = [];
      if (rand(3) === 0) {
        settlements.push({
          id: "s0",
          fromPerson: rand(2) === 0 ? MAYA : DANIEL,
          toPerson: rand(2) === 0 ? DANIEL : MAYA,
          amountMinor: rand(100000),
          currency: "ILS",
        });
      }

      const r = computeBalance(PEOPLE, expenses, settlements, "ILS");

      // Nothing is created or destroyed.
      expect(r.perPerson[MAYA].netMinor + r.perPerson[DANIEL].netMinor).toBe(0);
      expect(r.perPerson[MAYA].owedMinor + r.perPerson[DANIEL].owedMinor).toBe(
        r.totalSpentMinor,
      );
      expect(r.perPerson[MAYA].paidMinor + r.perPerson[DANIEL].paidMinor).toBe(
        r.totalSpentMinor,
      );
      expect(r.amountMinor).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("describeBalance", () => {
  const names = { [MAYA]: "Maya", [DANIEL]: "Daniel" };
  const fmt = (m: number) => formatMinor(m, "USD");

  it("names the debtor first", () => {
    const r = computeBalance(
      PEOPLE,
      [expense({ id: "e1", amountMinor: 25400, paidBy: DANIEL })],
      [],
      "USD",
    );
    expect(describeBalance(r, names, fmt)).toBe("Maya owes Daniel\n$127.00");
  });

  it("celebrates a settled trip", () => {
    const r = computeBalance(PEOPLE, [], [], "USD");
    expect(describeBalance(r, names, fmt)).toBe("You're all settled up 🎉");
  });
});


describe("trip isolation (Section 7)", () => {
  // The engine is a pure function of the rows it is given. The app always
  // queries with .eq('trip_id', …), so a trip's balance is computed from only
  // its own rows. This proves the engine reflects exactly the passed set and
  // nothing else — a second trip's expenses cannot influence the first's.
  it("a trip's numbers reflect only its own expenses", () => {
    const tripA = [
      expense({ id: "a1", amountMinor: 10000, paidBy: DANIEL }),
      expense({ id: "a2", amountMinor: 4000, paidBy: MAYA }),
    ];
    const tripB = [
      expense({ id: "b1", amountMinor: 999999, paidBy: DANIEL }),
      expense({ id: "b2", amountMinor: 500000, paidBy: MAYA }),
    ];

    const a = computeBalance(PEOPLE, tripA, [], "USD");
    // Recomputing A with B's rows appended would change A's numbers — proving
    // the engine's output is exactly the set it is handed. The app never mixes
    // the two, so this divergence is exactly what trip_id scoping prevents.
    const mixed = computeBalance(PEOPLE, [...tripA, ...tripB], [], "USD");

    expect(a.totalSpentMinor).toBe(14000);
    expect(mixed.totalSpentMinor).toBe(14000 + 1499999);
    expect(a.totalSpentMinor).not.toBe(mixed.totalSpentMinor);

    // Computing each trip separately (as the app does) keeps them independent.
    const b = computeBalance(PEOPLE, tripB, [], "USD");
    expect(a.totalSpentMinor).toBe(14000);
    expect(b.totalSpentMinor).toBe(1499999);
  });
});
