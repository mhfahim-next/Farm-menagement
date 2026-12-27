import { test } from "node:test";
import assert from "node:assert/strict";
import { daysToTake, feedLinks, feedUse } from "../../src/lib/feed-stock.ts";
import { lotsLeft, priceBySupplier, purchaseOwed, splitPaid, supplierMonth, supplierStatement, unpaidPurchases } from "../../src/lib/trade.ts";
import { buildReminders, forPerson } from "../../src/lib/reminders.ts";

test("money paid for several items fills them in order", () => {
  assert.deepEqual(splitPaid([600, 300, 100], 700), [600, 100, 0]);
  assert.deepEqual(splitPaid([0.1, 0.2], 0.3), [0.1, 0.2]);
  assert.deepEqual(splitPaid([600, 300], 0), [0, 0]);
});

test("goods returned come off the due unless the money was handed back", () => {
  assert.equal(purchaseOwed({ move_type: "return", total_cost: 200, paid_amount: 0 }), -200);
  assert.equal(purchaseOwed({ move_type: "return", total_cost: 200, paid_amount: null }), 0);
  const lines = supplierStatement(0, [
    { id: "a", move_type: "purchase" as const, move_date: "2026-12-01", total_cost: 1000, paid_amount: 0 },
    { id: "b", move_type: "return" as const, move_date: "2026-12-05", total_cost: 200, paid_amount: 0 },
  ], []);
  assert.deepEqual(lines.map((l) => l.balance), [1000, 800]);
  assert.deepEqual(supplierMonth(50, lines, "2026-12-02", "2026-12-31"), { opening: 1000, lines: [lines[1]], closing: 800 });
  assert.deepEqual(supplierMonth(50, lines, "2026-11-01", "2026-11-30"), { opening: 50, lines: [], closing: 50 });
});

test("the due is for the newest purchases: payments clear the oldest", () => {
  const p = (id: string, move_date: string, total_cost: number, paid_amount: number | null) => ({ id, move_date, total_cost, paid_amount });
  const list = [p("old", "2026-12-01", 1000, 0), p("paid", "2026-12-05", 900, null), p("new", "2026-12-10", 500, 100)];
  assert.deepEqual(unpaidPurchases(700, list).map((u) => [u.move.id, u.left]), [["new", 400], ["old", 300]]);
  assert.deepEqual(unpaidPurchases(300, list).map((u) => [u.move.id, u.left]), [["new", 300]]);
  assert.deepEqual(unpaidPurchases(-50, list), []);
});

test("lots that expire first are used first", () => {
  const lots = [{ id: "jan", expiry_date: "2027-01-10", quantity: 5 }, { id: "jun", expiry_date: "2027-06-01", quantity: 5 }];
  assert.deepEqual(lotsLeft(7, lots).map((x) => [x.lot.id, x.left]), [["jan", 2], ["jun", 5]]);
  assert.deepEqual(lotsLeft(4, lots).map((x) => [x.lot.id, x.left]), [["jun", 4]]);
  assert.deepEqual(lotsLeft(0, lots), []);
});

test("prices per supplier, cheapest first, with typed totals too", () => {
  const m = (supplier: string | null, move_date: string, quantity: number, unit_cost: number | null, total_cost: number | null, move_type: "purchase" | "return" = "purchase") => ({ supplier, supplier_id: supplier, move_date, quantity, unit_cost, total_cost, move_type });
  const rows = priceBySupplier([m("R", "2026-12-20", 10, 50, 500), m("R", "2026-12-01", 10, 40, 400), m("K", "2026-12-10", 10, null, 450), m("K", "2026-12-11", 1, 1, 1, "return"), m("Z", "2026-12-11", 5, null, null)]);
  assert.deepEqual(rows.map((r) => [r.supplier, r.last, r.average, r.times]), [["K", 45, 45, 1], ["R", 50, 45, 2]]);
});

test("cattle feed from the stock: shares, bags, and never more than there is", () => {
  const items = [
    { id: "bran", name: "Bran", unit: "kg" as const, unit_kg: null, on_hand: 100 },
    { id: "cake", name: "Cake", unit: "bag" as const, unit_kg: 50, on_hand: 0.1 },
    { id: "syrup", name: "Syrup", unit: "litre" as const, unit_kg: null, on_hand: 9 },
  ];
  const links = feedLinks([{ item_id: "bran", part: "concentrate", share: 60 }, { item_id: "cake", part: "concentrate", share: 40 }, { item_id: "syrup", part: "green", share: 100 }, { item_id: "x", part: "bad", share: 5 }, null]);
  assert.equal(links.length, 3);
  assert.deepEqual(feedUse(links, { concentrateKg: 50, strawKg: 20, greenKg: 10 }, items).map((u) => [u.item.id, u.need, u.take]), [["bran", 30, 30], ["cake", 0.4, 0.1]]);
});

test("the daily job starts after the last day and catches up at most three", () => {
  assert.deepEqual(daysToTake("2026-12-27", "2026-12-27"), []);
  assert.deepEqual(daysToTake("2026-12-26", "2026-12-27"), ["2026-12-27"]);
  assert.deepEqual(daysToTake("2026-12-01", "2027-01-01"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});

test("reminders for a promised payment and for goods about to expire", () => {
  const list = buildReminders({
    today: "2026-12-27", hour: 8, currency: "BDT", health: [], flockHealth: [], breeding: [], lowStock: [], dues: { buyers: 0, total: 0 },
    milkEnteredToday: null, eggsEnteredToday: null, batches: [], fattening: null, plan: null,
    supplierDues: [{ supplierId: "s", supplier: "Rahim", date: "2026-12-29", total: 600 }, { supplierId: "s", supplier: "Rahim", date: "2026-12-30", total: 100 }],
    expiring: [{ id: "m", itemId: "i", name: "FMD", left: 3, unit: "dose", date: "2026-12-26" }, { id: "n", itemId: "i", name: "FMD", left: 3, unit: "dose", date: "2027-02-26" }],
  });
  assert.deepEqual(list.map((r) => [r.kind, r.days]), [["expiry", -1], ["supplier_due", 2]]);
  assert.equal(forPerson(list, { role: "worker" }).length, 0);
  assert.equal(forPerson(list, { role: "owner", muted: ["dues"] }).length, 1);
});
