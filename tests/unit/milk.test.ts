import { test } from "node:test";
import assert from "node:assert/strict";
import { litresBySession, milkSheetTotal } from "../../src/lib/milk.ts";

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
