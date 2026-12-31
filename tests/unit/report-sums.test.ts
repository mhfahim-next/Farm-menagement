import assert from "node:assert/strict";
import { test } from "node:test";
import { countBirths, soldAnimals, feedLines, milkYear, milkBook, milkSaleAverage, milkDayStats, milkByDay, addSummaries, ageDue, costsByMonth, datePresets, duesAt, herdAt, milkPerCow, monthPair, rangeBefore } from "../../src/lib/report-sums.ts";

test("date buttons", () => {
  const p = datePresets("2026-01-15");
  assert.deepEqual(p.lastMonth, { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(p.thisMonth, { from: "2026-01-01", to: "2026-01-15" });
  assert.deepEqual(p.thisYear, { from: "2026-01-01", to: "2026-01-15" });
  assert.equal(p.last30.from, "2025-12-17");
  assert.deepEqual(datePresets("2027-01-01").yesterday, { from: "2026-12-31", to: "2026-12-31" });
  assert.deepEqual(p.today, { from: "2026-01-15", to: "2026-01-15" });
});

test("a running month is compared with the same days before", () => {
  assert.deepEqual(monthPair("2026-12", "2026-12-28"), { now: { from: "2026-12-01", to: "2026-12-28" }, before: { from: "2026-11-01", to: "2026-11-28" }, partial: true });
  assert.deepEqual(monthPair("2026-03", "2026-03-30").before, { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(monthPair("2026-11", "2026-12-28"), { now: { from: "2026-11-01", to: "2026-11-30" }, before: { from: "2026-10-01", to: "2026-10-31" }, partial: false });
  assert.deepEqual(rangeBefore({ from: "2026-12-01", to: "2026-12-10" }), { from: "2026-11-21", to: "2026-11-30" });
});

test("a due belongs to the newest entries, the rest is old", () => {
  const e = [{ day: "2026-10-01", owed: 500 }, { day: "2026-11-10", owed: 300 }, { day: "2026-12-20", owed: 200 }];
  assert.deepEqual(ageDue(600, e, "2026-12-28"), { d30: 200, d60: 300, older: 100, total: 600 });
  assert.deepEqual(ageDue(1500, e, "2026-12-28"), { d30: 200, d60: 300, older: 1000, total: 1500 });
  assert.deepEqual(ageDue(-50, e, "2026-12-28"), { d30: 0, d60: 0, older: 0, total: 0 });
});

test("dues on a day; an advance doesn't hide another's due", () => {
  const rows = [{ who: "a", day: "2026-12-01", due: 100 }, { who: "a", day: "2026-12-05", due: -100 }, { who: "b", day: "2026-12-02", due: -40 }];
  assert.equal(duesAt(rows, "2026-12-03"), 100);
  assert.equal(duesAt(rows, "2026-12-05"), 0);
});

test("milk per cow", () => {
  const m = (cattle_id: string, record_date: string, quantity_liters: number) => ({ cattle_id, record_date, quantity_liters });
  const out = milkPerCow([m("a", "2026-12-01", 6), m("a", "2026-12-01", 4), m("a", "2026-12-02", 8), m("a", "2026-11-30", 12), m("b", "2026-12-01", 15), m("c", "2026-11-30", 5)], { from: "2026-12-01", to: "2026-12-02" });
  assert.deepEqual(out, [
    { cow: "b", days: 1, total: 15, avg: 15, best: 15, before: null },
    { cow: "a", days: 2, total: 18, avg: 9, best: 10, before: 12 },
  ]);
});

test("costs per category and month", () => {
  const out = costsByMonth([
    { txn_date: "2026-11-05", category: "Feed", amount: 100 },
    { txn_date: "2026-12-05", category: "Feed", amount: 200 },
    { txn_date: "2026-12-06", category: "Labour", amount: 100 },
  ]);
  assert.deepEqual(out.months, ["2026-11", "2026-12"]);
  assert.deepEqual(out.lines, [{ category: "Feed", months: [100, 200], total: 300, share: 75 }, { category: "Labour", months: [0, 100], total: 100, share: 25 }]);
});

test("animals on a day, and months added up", () => {
  const a = { status: "active", left_on: null, purchase_date: null, date_of_birth: "2026-12-10", created_at: "2026-12-10T00:00:00Z" };
  const sold = { ...a, status: "sold", left_on: "2026-12-20", date_of_birth: "2024-01-01" };
  assert.equal(herdAt([a, sold], "2026-12-05"), 1);
  assert.equal(herdAt([a, sold], "2026-12-15"), 2);
  assert.equal(herdAt([a, sold], "2026-12-20"), 1);
  assert.deepEqual(addSummaries([{ month: "2026-11", x: 1 }, { month: "2026-12", x: 2 }]), { month: "2026-11", x: 3 });
  assert.equal(addSummaries([]), null);
});

test("the milk account: made, sold, paid, per day", () => {
  const m = (record_date: string, session: string, quantity_liters: number, cattle_id = "a") => ({ cattle_id, record_date, session, quantity_liters });
  const s = (sale_date: string, session: string | null, quantity: number, amount: number, paid_amount: number) => ({ sale_date, session, quantity, unit: "litre", amount, paid_amount });
  const book = milkBook(
    [m("2026-12-01", "morning", 10), m("2026-12-01", "morning", 5, "b"), m("2026-12-01", "evening", 7), m("2026-12-02", "morning", 6)],
    [s("2026-12-01", "morning", 12, 960, 960), s("2026-12-01", "evening", 5, 400, 100), s("2026-12-01", null, 2, 160, 0)],
    [{ pay_date: "2026-12-03", amount: 300 }],
  );
  assert.deepEqual(book.map((d) => d.day), ["2026-12-01", "2026-12-02", "2026-12-03"]);
  assert.deepEqual(book[0], {
    day: "2026-12-01",
    made: { day: "2026-12-01", morning: 15, evening: 7, other: null, total: 22, cows: 2 },
    litres: { morning: 12, evening: 5, none: 2, total: 19 },
    value: { morning: 960, evening: 400, none: 160, total: 1520 },
    received: 1060,
    due: 460,
    collected: 0,
  });
  assert.equal(book[2].made, null);
  assert.equal(book[2].collected, 300);
  const days = book.flatMap((d) => (d.made ? [d.made] : []));
  // Today has only its morning so far: it isn't the lowest day.
  assert.equal(milkDayStats(days, "2026-12-02")!.lowest.day, "2026-12-01");
  assert.deepEqual([milkDayStats(days, "2026-12-09")!.perDay, milkDayStats(days, "2026-12-09")!.perCow], [14, 9.33]);
  assert.equal(milkDayStats([], "2026-12-09"), null);
  // Two days with milk; the day with only an old due paid doesn't count, nor does a today without its evening.
  assert.deepEqual(milkSaleAverage(book, "2026-12-09"), { litres: 9.5, value: 760 });
  assert.deepEqual(milkSaleAverage(book, "2026-12-02"), { litres: 19, value: 1520 });
  assert.equal(milkSaleAverage([], "2026-12-09"), null);
});

test("a year of milk sales: each month's due adds to what was owed", () => {
  const s = (buyer_id: string | null, sale_date: string, quantity: number, amount: number, paid_amount: number) => ({ buyer_id, sale_date, quantity, unit: "litre", amount, paid_amount });
  const sales = [s("a", "2025-12-30", 10, 700, 200), s("a", "2026-01-05", 20, 1400, 400), s(null, "2026-01-31", 5, 350, 350), s("a", "2026-03-01", 10, 700, 0)];
  const pays = [{ buyer_id: "a", pay_date: "2025-12-31", amount: 100 }, { buyer_id: "a", pay_date: "2026-02-10", amount: 900 }, { buyer_id: "eggs", pay_date: "2026-02-11", amount: 5000 }];
  const y = milkYear(sales, pays, "2026", "2026-03-15");
  assert.equal(y.opening, 400);
  assert.equal(y.months.length, 3); // the months to come aren't there
  assert.deepEqual(y.months[0], { month: "2026-01", litres: 25, value: 1750, cash: 750, due: 1000, collected: 0, received: 750, balance: 1400 });
  assert.deepEqual(y.months[1], { month: "2026-02", litres: 0, value: 0, cash: 0, due: 0, collected: 900, received: 900, balance: 500 });
  assert.equal(y.closing, 1200);
  assert.equal(milkYear(sales, pays, "2025", "2026-03-15").closing, y.opening);
  assert.equal(milkYear(sales, pays, "2025", "2026-03-15").months.length, 12);
});

test("feed over a month: opening + bought − used ± other = closing", () => {
  const m = (item_id: string, move_date: string, move_type: "purchase" | "use" | "adjust" | "return", quantity: number) => ({ item_id, move_date, move_type, quantity });
  const range = { from: "2026-12-01", to: "2026-12-29" };
  const out = feedLines([m("bran", "2026-11-20", "purchase", 500), m("bran", "2026-11-25", "use", 100.5), m("bran", "2026-12-05", "purchase", 200), m("bran", "2026-12-06", "use", 0.1), m("bran", "2026-12-07", "use", 0.2), m("bran", "2026-12-08", "return", 50), m("bran", "2026-12-09", "adjust", -9.5), m("bran", "2026-12-30", "use", 40), m("gone", "2026-10-01", "purchase", 5), m("gone", "2026-10-02", "use", 5)], range);
  assert.deepEqual(out, [{ item: "bran", opening: 399.5, bought: 200, used: 0.3, other: -59.5, closing: 539.7 }]);
});

test("births: registered young ones, plus calvings whose calf was never registered; twins are two", () => {
  const calving = (cattle_id: string, event_date: string) => ({ cattle_id, event_date });
  const calf = (mother_id: string | null, date_of_birth: string) => ({ mother_id, date_of_birth });
  assert.deepEqual(countBirths([calving("a", "2026-12-05"), calving("b", "2026-12-10")], [calf("a", "2026-12-05")]), { total: 2, unlisted: 1 });
  assert.deepEqual(countBirths([calving("a", "2026-12-05")], [calf("a", "2026-12-04"), calf("a", "2026-12-05")]), { total: 2, unlisted: 0 });
  assert.deepEqual(countBirths([], [calf(null, "2026-12-01")]), { total: 1, unlisted: 0 });
  assert.deepEqual(countBirths([], []), { total: 0, unlisted: 0 });
});

test("animals sold: with a tag, without one, only marked as sold; never hens, never twice", () => {
  const animal = (id: string, status: string, left_on: string | null = null) => ({ id, status, left_on });
  const sale = (o: object) => ({ sale_date: "2026-12-10", cattle_id: null, flock_id: null, module: "dairy", unit: "head", quantity: 1, amount: 100, paid_amount: 100, ...o });
  const range = { from: "2026-12-01", to: "2026-12-31" };
  const out = soldAnimals(
    [animal("a", "sold", "2026-12-10"), animal("b", "sold", "2026-12-05"), animal("c", "active"), animal("d", "sold", "2026-11-30"), animal("e", "sold", "2026-12-20")],
    [sale({ cattle_id: "a" }), sale({ quantity: 3 }), sale({ module: "layer", quantity: 40 }), sale({ flock_id: "f" }), sale({ cattle_id: "e", sale_date: "2026-11-20" })],
    range,
  );
  assert.deepEqual(out.map((x) => [x.day, x.animal?.id ?? null, Boolean(x.sale), x.count]), [["2026-12-05", "b", false, 1], ["2026-12-10", "a", true, 1], ["2026-12-10", null, true, 3]]);
});

test("milk written for the herd as a whole belongs to no cow and gives no average per cow", () => {
  const m = (cattle_id: string | null, record_date: string, quantity_liters: number) => ({ cattle_id, record_date, session: "morning", quantity_liters });
  const rows = [m("a", "2026-12-01", 6), m("b", "2026-12-01", 4), m(null, "2026-12-02", 30), m("a", "2026-12-02", 5), m(null, "2026-12-03", 0), m("a", "2026-12-03", 8)];
  const days = milkByDay(rows);
  assert.deepEqual(days.map((d) => [d.total, d.cows]), [[10, 2], [35, 0], [8, 1]]);
  assert.deepEqual([milkDayStats(days, "2026-12-09")!.perDay, milkDayStats(days, "2026-12-09")!.perCow], [17.67, 6]);
  assert.deepEqual(milkPerCow(rows, { from: "2026-12-01", to: "2026-12-03" }).map((c) => c.cow), ["a", "b"]);
});
