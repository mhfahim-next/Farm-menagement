import assert from "node:assert/strict";
import { test } from "node:test";
import { costFrom, milkByCow, sameDate, daySummary, moneyByDay, periodOf, salesByDay, salesTotals } from "../../src/lib/daily.ts";

import { monthResults, type MonthSummary } from "../../src/lib/profit.ts";

const T = "2026-12-28";

test("the period: today by default, a day, a month, and nothing after today", () => {
  assert.deepEqual(periodOf({}, T), { mode: "day", value: T, from: T, to: T, prev: "2026-12-27", next: null });
  assert.equal(periodOf({ day: "2026-12-31" }, "2027-01-02").next, "2027-01-01");
  assert.equal(periodOf({ day: "2026-02-31" }, T).value, T);
  const m = periodOf({ month: "2026-02" }, T);
  assert.deepEqual([m.mode, m.from, m.to, m.prev, m.next], ["month", "2026-02-01", "2026-02-28", "2026-01", "2026-03"]);
  assert.equal(periodOf({ month: "2026-12" }, T).next, null);
  assert.equal(periodOf({ month: "2026-13" }, T).mode, "day");
});

const sale = (sale_date: string, amount: number, paid_amount: number, x: object = {}) => ({ sale_date, amount, paid_amount, product: "milk", unit: "litre", quantity: amount / 75, ...x });

test("a day's sales: money received counts old dues, new dues do not shrink by them", () => {
  const sales = [sale(T, 3000, 2000), sale(T, 900, 400), sale(T, 1500, 1500), sale("2026-12-27", 40, 40, { product: "eggs", unit: "hali", quantity: 1 })];
  const pays = [{ pay_date: T, amount: 1000 }, { pay_date: "2026-12-26", amount: 5 }];
  assert.deepEqual(salesTotals(sales.slice(0, 3), pays.slice(0, 1)), { sold: 5400, received: 4900, owed: 1500, litres: 72, eggs: 0 });
  const days = salesByDay(sales, pays);
  assert.deepEqual(days.map((d) => [d.day, d.sold, d.received]), [[T, 5400, 4900], ["2026-12-27", 40, 40], ["2026-12-26", 0, 5]]);
  assert.equal(days[1].eggs, 4);
  assert.equal(days.reduce((s, d) => s + d.received, 0), salesTotals(sales, pays).received);
});

test("income and expense per day, with goods returned as a negative expense", () => {
  const rows = [{ txn_date: "2026-12-27", txn_type: "expense", amount: 2400.1 }, { txn_date: "2026-12-27", txn_type: "expense", amount: -400.2 }, { txn_date: T, txn_type: "income", amount: 5400 }] as const;
  assert.deepEqual(moneyByDay([...rows]), [{ day: T, income: 5400, expense: 0 }, { day: "2026-12-27", income: 0, expense: 1999.9 }]);
});

test("a day's profit spreads the last 30 days' spending, and keeps the day's own milk and income", () => {
  const zero: MonthSummary = { month: "2026-12-01", milk_litres: 0, eggs_collected: 0, eggs_broken: 0, layer_feed_kg: 0, dairy_income: 0, dairy_expense: 0, layer_income: 0, layer_expense: 0, general_income: 0, general_expense: 0, dairy_feed_expense: 0, layer_feed_expense: 0, milk_sold_litres: 0, milk_sales_amount: 0, eggs_sold: 0, egg_sales_amount: 0 };
  assert.equal(costFrom(T), "2026-11-29");
  const day = { ...zero, milk_litres: 72, dairy_income: 5400, dairy_expense: 18000 };
  const last30 = [{ ...zero, dairy_expense: 60000, dairy_feed_expense: 60000 }, { ...zero, dairy_expense: 18000, general_expense: 3000 }];
  const r = monthResults(daySummary(day, last30), true, false).dairy;
  assert.deepEqual([r.produced, r.income, r.cost, r.profit], [72, 5400, 2700, 2700]);
});

test("a cow's morning and evening milk share one line", () => {
  const r = (cattle_id: string, session: string, quantity_liters: number, fat_percent: number | null = null, notes: string | null = null, record_date = T) => ({ record_date, cattle_id, session, quantity_liters, fat_percent, notes });
  assert.deepEqual(milkByCow([r("a", "morning", 6, 4), r("b", "morning", 5), r("a", "evening", 2, 5, "ok"), r("a", "morning", 1, null, null, "2026-12-26")]), [
    { day: T, cow: "a", morning: 6, evening: 2, other: null, total: 8, fat: 4.25, notes: "ok" },
    { day: T, cow: "b", morning: 5, evening: null, other: null, total: 5, fat: null, notes: "" },
    { day: "2026-12-26", cow: "a", morning: 1, evening: null, other: null, total: 1, fat: null, notes: "" },
  ]);
});

test("lines of one date go together, a long day in parts", () => {
  assert.deepEqual(sameDate(["a", "a", "b", "a"], (x) => x), [["a", "a"], ["b"], ["a"]]);
  assert.deepEqual(sameDate([1, 1, 1], (x) => x, 2), [[1, 1], [1]]);
});

test("milk sold by the kilogram counts in litres", () => {
  assert.equal(salesTotals([sale("2026-12-01", 750, 750), sale("2026-12-01", 750, 0, { unit: "kg", quantity: 10.3 })], []).litres, 20);
});
