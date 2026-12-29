import assert from "node:assert/strict";
import { test } from "node:test";
import { addSummaries, ageDue, costsByMonth, datePresets, duesAt, herdAt, milkPerCow, monthPair, rangeBefore } from "../../src/lib/report-sums.ts";

test("date buttons", () => {
  const p = datePresets("2026-01-15");
  assert.deepEqual(p.lastMonth, { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(p.thisMonth, { from: "2026-01-01", to: "2026-01-15" });
  assert.deepEqual(p.thisYear, { from: "2026-01-01", to: "2026-01-15" });
  assert.equal(p.last30.from, "2025-12-17");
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
