import assert from "node:assert/strict";
import { test } from "node:test";
import { byHabit, dayToCopy, feedDays, priceOn, usedDays, usedLately } from "../../src/lib/feed-day.ts";
import { daysLeft } from "../../src/lib/trade.ts";

const rows = [
  { item_id: "bran", move_date: "2026-12-28", quantity: 10.1 },
  { item_id: "bran", move_date: "2026-12-28", quantity: 0.2 },
  { item_id: "cake", move_date: "2026-12-28", quantity: 5 },
  { item_id: "bran", move_date: "2026-12-25", quantity: 9 },
];

test("a day's feed by item, and the day to copy from", () => {
  const days = feedDays(rows);
  assert.deepEqual(days["2026-12-28"], { bran: 10.3, cake: 5 });
  assert.equal(dayToCopy(days, "2026-12-29"), "2026-12-28");
  assert.equal(dayToCopy(days, "2026-12-28"), "2026-12-25");
  assert.equal(dayToCopy(days, "2026-12-25"), null);
});

test("the feeds given most often come first", () => {
  const items = [{ id: "salt", name: "Salt" }, { id: "cake", name: "Cake" }, { id: "bran", name: "Bran" }, { id: "corn", name: "Corn" }];
  assert.deepEqual(byHabit(items, feedDays(rows)).map((i) => i.id), ["bran", "cake", "corn", "salt"]);
});

test("how long a feed lasts: a new one counts from its first day, never under a week", () => {
  assert.equal(usedDays("2026-12-20", "2026-12-29"), 10);
  assert.equal(usedDays("2026-12-29", "2026-12-29"), 7);
  assert.equal(usedDays("2026-10-01", "2026-12-29"), 30);
  assert.equal(daysLeft({ on_hand: 200, used_30d: 200, used_days: 10 }), 10);
  assert.equal(daysLeft({ on_hand: 200, used_30d: 200 }), 30);
});

test("used yesterday, today and this month; on the 1st, yesterday belongs to the month before", () => {
  const more = [...rows, { item_id: "bran", move_date: "2026-12-29", quantity: 7 }, { item_id: "bran", move_date: "2026-11-30", quantity: 50 }];
  assert.deepEqual(usedLately(more, { today: "2026-12-29", yesterday: "2026-12-28", month: "2026-12-01" }).bran, { yesterday: 10.3, today: 7, month: 26.3 });
  assert.deepEqual(usedLately(more, { today: "2026-12-01", yesterday: "2026-11-30", month: "2026-12-01" }).bran, { yesterday: 50, today: 0, month: 0 });
});

test("the last price paid by that day; a later purchase doesn't change earlier days", () => {
  const prices = [{ day: "2026-12-03", price: 40 }, { day: "2026-12-20", price: 50 }, { day: "2026-12-20", price: 52 }];
  assert.equal(priceOn(prices, "2026-12-19"), 40);
  assert.equal(priceOn(prices, "2026-12-20"), 52);
  assert.equal(priceOn(prices, "2026-12-29"), 52);
  assert.equal(priceOn(prices, "2026-12-01"), 40);
  assert.equal(priceOn([], "2026-12-29"), null);
  assert.equal(priceOn(undefined, "2026-12-29"), null);
});
