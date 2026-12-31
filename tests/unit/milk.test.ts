import { test } from "node:test";
import assert from "node:assert/strict";
import { litresBySession, milkList, milkSheetTotal } from "../../src/lib/milk.ts";

test("in the morning there is no day total and no warning", () => {
  assert.deepEqual(milkSheetTotal({ typed: ["8.5", "7", "", "10"], session: "morning", others: [] }), {
    litres: 25.5, filled: 3, day: null, morningMissing: false,
  });
});

test("in the evening the saved morning is added", () => {
  const r = milkSheetTotal({ typed: ["0.1", "0.2"], session: "evening", others: [{ session: "morning", litres: 31 }] });
  assert.deepEqual(r, { litres: 0.3, filled: 2, day: 31.3, morningMissing: false });
});

test("an evening without a morning warns, also when another milking is saved", () => {
  assert.equal(milkSheetTotal({ typed: ["5"], session: "evening", others: [] }).morningMissing, true);
  const r = milkSheetTotal({ typed: ["5"], session: "evening", others: [{ session: "other", litres: 2 }] });
  assert.deepEqual([r.morningMissing, r.day], [true, 7]);
});

test("cows no longer on the sheet still count, and bad input does not", () => {
  const r = milkSheetTotal({ typed: ["4", "-3", "abc", "0"], session: "morning", others: [], offSheet: 6 });
  assert.deepEqual([r.litres, r.filled], [10, 2]);
});

test("saved rows are added up per session", () => {
  assert.deepEqual(
    litresBySession([{ session: "morning", quantity_liters: "8.5" }, { session: "evening", quantity_liters: 0 }, { session: "morning", quantity_liters: 7 }]),
    [{ session: "morning", litres: 15.5 }, { session: "evening", litres: 0 }],
  );
});

test("cows are part of the herd's own total, and count alone once they pass it", () => {
  const sheet = (typed: string[]) => milkSheetTotal({ typed, session: "morning", others: [], herd: 34 }).litres;
  assert.deepEqual([sheet(["8", "6"]), sheet(["20", "19"]), sheet([])], [34, 39, 34]);
});

test("the list says how a day was written and which of the last days are missing", () => {
  const row = (cattle_id: string | null, record_date: string, session: string, quantity_liters: number) => ({ cattle_id, record_date, session, quantity_liters });
  const list = milkList(
    [row(null, "2026-12-30", "morning", 20), row("a", "2026-12-30", "morning", 14), row("a", "2026-12-28", "morning", 7), row("b", "2026-12-28", "evening", 0)],
    "2026-12-31",
    ["2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27"],
  );
  assert.deepEqual(list.map((d) => [d.day, d.morning, d.evening, d.total, d.cows, d.herd]), [
    ["2026-12-31", null, null, 0, 0, false],
    ["2026-12-30", 34, null, 34, 1, true],
    ["2026-12-29", null, null, 0, 0, false],
    ["2026-12-28", 7, 0, 7, 2, false],
  ]);
  assert.deepEqual(milkList([], "2026-12-31", ["2026-12-31"]), []);
});

test("on the first days of a month a day nobody wrote down is still listed, when there was milk before", () => {
  assert.deepEqual(milkList([], "2027-01-02", ["2027-01-02", "2027-01-01"], true).map((d) => d.day), ["2027-01-02", "2027-01-01"]);
});
