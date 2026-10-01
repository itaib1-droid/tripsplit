import ExcelJS from "exceljs";
import { requireTrip } from "@/lib/auth";
import { getCurrency } from "@/lib/currencies";
import { categoryLabel } from "@/lib/categories";
import { describeSplit } from "@/lib/split";
import { formatDate } from "@/lib/dates";
import {
  computeBalance,
  describeBalance,
  expenseBaseShares,
  expenseBaseTotal,
} from "@/lib/balance";
import { formatMinor } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { EXPENSE_SELECT, toBalanceExpense, toBalanceSettlement } from "@/lib/queries";
import type {
  ActivityRow,
  ExpenseWithSplits,
  SettlementRow,
} from "@/lib/supabase/types";

// Node runtime — exceljs is not edge-compatible.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  other: "Other",
};

/** Minor units -> a plain number in major units, for real Excel cells. */
function toMajor(minor: number, code: string): number {
  return minor / 10 ** getCurrency(code).decimals;
}

function numFmt(code: string): string {
  return getCurrency(code).decimals > 0 ? "#,##0.00" : "#,##0";
}

export async function GET(request: Request) {
  const tripId = new URL(request.url).searchParams.get("trip") ?? "";
  const { trip, members: people } = await requireTrip(tripId);
  const base = trip.base_currency;
  const baseFmt = numFmt(base);

  const supabase = await createClient();
  const [{ data: expenseData }, { data: settlementData }, { data: activityData }] =
    await Promise.all([
      supabase
        .from("expenses")
        .select(EXPENSE_SELECT)
        .eq("trip_id", trip.id)
        .is("deleted_at", null)
        .order("date", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("settlements")
        .select("*")
        .eq("trip_id", trip.id)
        .order("date", { ascending: true }),
      supabase
        .from("activity_log")
        .select("*")
        .eq("trip_id", trip.id)
        .order("created_at", { ascending: true }),
    ]);

  const expenses = (expenseData ?? []) as ExpenseWithSplits[];
  const settlements = (settlementData ?? []) as SettlementRow[];
  const activity = (activityData ?? []) as ActivityRow[];

  const balance = computeBalance(
    people.map((p) => p.id),
    expenses.map(toBalanceExpense),
    settlements.map(toBalanceSettlement),
    base,
  );

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "TripSplit";
  wb.created = new Date();

  const HEAD = { bold: true } as const;

  // ---- Summary ----
  const summary = wb.addWorksheet("Summary");
  summary.columns = [{ width: 22 }, { width: 20 }, { width: 20 }, { width: 16 }];
  summary.addRow(["TripSplit export"]).font = { bold: true, size: 14 };
  summary.addRow(["Trip", trip.name]);
  summary.addRow(["Base currency", base]);
  summary.addRow(["Exported", new Date().toISOString().slice(0, 10)]);
  summary.addRow([]);
  const statement = describeBalance(balance, names, (m) => formatMinor(m, base)).replace(
    "\n",
    " ",
  );
  const bRow = summary.addRow(["Balance", statement]);
  bRow.font = { bold: true };
  summary.addRow(["Total spent", toMajor(balance.totalSpentMinor, base)]).getCell(2).numFmt =
    baseFmt;
  summary.addRow(["Expenses", balance.expenseCount]);
  summary.addRow(["Settlements", settlements.length]);
  summary.addRow([]);

  const perHead = summary.addRow([
    "Person",
    `Paid (${base})`,
    `Share of costs (${base})`,
    `Net (${base})`,
  ]);
  perHead.font = HEAD;
  for (const person of people) {
    const b = balance.perPerson[person.id];
    const row = summary.addRow([
      person.name,
      toMajor(b.paidMinor, base),
      toMajor(b.owedMinor, base),
      toMajor(b.netMinor, base),
    ]);
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = baseFmt));
  }

  // ---- Expenses ----
  const sheet = wb.addWorksheet("Expenses");
  const shareCols = people.map((p) => `${p.name} owes (${base})`);
  sheet.columns = [
    { header: "Date", width: 12 },
    { header: "Description", width: 26 },
    { header: "Category", width: 14 },
    { header: "Amount", width: 12 },
    { header: "Currency", width: 9 },
    { header: "Rate", width: 10 },
    { header: `Amount (${base})`, width: 14 },
    { header: "Approx rate", width: 11 },
    { header: "Paid by", width: 14 },
    { header: "Split", width: 16 },
    ...shareCols.map((h) => ({ header: h, width: 16 })),
    { header: "Note", width: 30 },
  ];
  sheet.getRow(1).font = HEAD;

  for (const e of expenses) {
    const be = toBalanceExpense(e);
    const baseTotal = expenseBaseTotal(be, base);
    const baseShares = expenseBaseShares(be, base);
    const shareByPerson: Record<string, number> = {};
    be.splits.forEach((sp, i) => {
      shareByPerson[sp.personId] = baseShares[i];
    });

    const row = sheet.addRow([
      formatDate(e.date),
      e.description,
      categoryLabel(e.category),
      toMajor(e.amount_minor, e.currency),
      e.currency,
      e.exchange_rate ? Number(e.exchange_rate) : "",
      toMajor(baseTotal, base),
      e.rate_approximate ? "yes" : "",
      nameOf(e.paid_by),
      describeSplit(e.split_method),
      ...people.map((p) => toMajor(shareByPerson[p.id] ?? 0, base)),
      e.note ?? "",
    ]);
    row.getCell(4).numFmt = numFmt(e.currency);
    row.getCell(7).numFmt = baseFmt;
    people.forEach((_, i) => (row.getCell(11 + i).numFmt = baseFmt));
  }

  if (expenses.length > 0) {
    const totalRow = sheet.addRow([
      "",
      "Total",
      "",
      "",
      "",
      "",
      toMajor(balance.totalSpentMinor, base),
      "",
      "",
      "",
      ...people.map((p) => toMajor(balance.perPerson[p.id].owedMinor, base)),
      "",
    ]);
    totalRow.font = HEAD;
    totalRow.getCell(7).numFmt = baseFmt;
    people.forEach((_, i) => (totalRow.getCell(11 + i).numFmt = baseFmt));
  }

  // ---- Settlements ----
  const settleSheet = wb.addWorksheet("Settlements");
  settleSheet.columns = [
    { header: "Date", width: 12 },
    { header: "From", width: 14 },
    { header: "To", width: 14 },
    { header: "Amount", width: 12 },
    { header: "Currency", width: 9 },
    { header: "Method", width: 16 },
  ];
  settleSheet.getRow(1).font = HEAD;
  for (const st of settlements) {
    const row = settleSheet.addRow([
      formatDate(st.date),
      nameOf(st.from_person),
      nameOf(st.to_person),
      toMajor(st.amount_minor, st.currency),
      st.currency,
      METHOD_LABEL[st.method] ?? st.method,
    ]);
    row.getCell(4).numFmt = numFmt(st.currency);
  }

  // ---- Activity ----
  const act = wb.addWorksheet("Activity");
  act.columns = [
    { header: "When", width: 20 },
    { header: "Who", width: 14 },
    { header: "Action", width: 16 },
    { header: "Summary", width: 50 },
  ];
  act.getRow(1).font = HEAD;
  for (const a of activity) {
    act.addRow([
      new Date(a.created_at).toISOString().slice(0, 16).replace("T", " "),
      a.actor_person_id ? nameOf(a.actor_person_id) : "—",
      a.action.replace(/_/g, " "),
      a.summary,
    ]);
  }

  const buffer = await wb.xlsx.writeBuffer();

  const safeName = trip.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-") || "trip";
  const filename = `tripsplit-${safeName}-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new Response(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
