import assert from "node:assert/strict";
import { test } from "node:test";
import { milkLeftOn, milkLitres, milkStockBetween, milkStockDays, milkStockOn } from "../../src/lib/milk-stock.ts";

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

test("the stock on one day: also a quiet day, and nothing before it was started", () => {
  const move = (day: string, made: number, sold: number) => ({ day, made, sold, used: 0, counted: 0 });
  const days = milkStockDays(12, [move("2026-12-29", 122, 107), move("2026-12-31", 50, 60)]);
  assert.equal(milkStockOn("2026-12-28", 12, days, "2026-12-27"), null);
  assert.deepEqual([milkStockOn("2026-12-28", 12, days, "2026-12-28")!.opening, milkStockOn("2026-12-28", 12, days, "2026-12-28")!.closing], [12, 12]);
  assert.deepEqual([milkStockOn("2026-12-28", 12, days, "2026-12-29")!.opening, milkStockOn("2026-12-28", 12, days, "2026-12-29")!.closing], [12, 27]);
  const quiet = milkStockOn("2026-12-28", 12, days, "2026-12-30")!;
  assert.deepEqual([quiet.opening, quiet.made, quiet.sold, quiet.closing], [27, 0, 0, 27]);
});

test("a month shows every day, from the first or from the start of the stock, up to today", () => {
  const days = milkStockDays(10, [{ day: "2026-12-03", made: 80, sold: 77, used: 0, counted: 0 }, { day: "2026-12-05", made: 0, sold: 3, used: 0, counted: 0 }]);
  const show = (start: string, from: string, to: string, today: string) => milkStockBetween(start, 10, days, { from, to }, today).map((d) => [d.day.slice(5), d.opening, d.closing]);
  assert.deepEqual(show("2026-12-01", "2026-12-01", "2026-12-31", "2026-12-06"), [["12-01", 10, 10], ["12-02", 10, 10], ["12-03", 10, 13], ["12-04", 13, 13], ["12-05", 13, 10], ["12-06", 10, 10]]);
  assert.deepEqual(show("2026-12-03", "2026-12-01", "2026-12-04", "2026-12-31").map((d) => d[0]), ["12-03", "12-04"]);
  assert.deepEqual(show("2026-12-03", "2027-01-01", "2027-01-31", "2027-01-02"), [["01-01", 10, 10], ["01-02", 10, 10]]);
  assert.deepEqual(show("2026-12-03", "2026-11-01", "2026-11-30", "2026-12-31"), []);
});
