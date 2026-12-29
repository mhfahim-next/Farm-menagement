import assert from "node:assert/strict";
import { test } from "node:test";
import { milkLeftOn, milkLitres, milkStockDays } from "../../src/lib/milk-stock.ts";

const m = (day: string, made: number, sold: number, used = 0, counted = 0) => ({ day, made, sold, used, counted });

test("unsold milk is there the next day", () => {
  const days = milkStockDays(0, [m("2026-12-02", 140, 0), m("2026-12-01", 140, 120)]);
  assert.deepEqual(days.map((d) => [d.day, d.opening, d.closing]), [["2026-12-01", 0, 20], ["2026-12-02", 20, 160]]);
  assert.equal(milkLeftOn(0, days, "2026-12-02"), 160);
  assert.equal(milkLeftOn(0, days, "2026-12-05"), 160);
  assert.equal(milkLeftOn(0, days, "2026-12-01"), 20);
});

test("milk sold on a later day can't be sold again on an earlier one", () => {
  const days = milkStockDays(5, [m("2026-12-01", 100, 50), m("2026-12-02", 10, 60, 1, -1)]);
  assert.equal(milkLeftOn(5, days, "2026-12-01"), 3);
  assert.equal(milkLeftOn(5, [], "2026-12-01"), 5);
  assert.equal(milkLitres(103, "kg"), 100);
});
