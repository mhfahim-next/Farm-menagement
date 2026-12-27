import { test } from "node:test";
import assert from "node:assert/strict";
import { purchaseOwed, purchasePaid, supplierStatement } from "../../src/lib/trade.ts";

const pay = (id: string, pay_date: string, amount: number) => ({ id, supplier_id: "s", pay_date, amount, method: "cash" as const, notes: null });
const buy = (id: string, move_date: string, total_cost: number | null, paid_amount: number | null) => ({ id, move_date, total_cost, paid_amount });

test("what is paid at purchase", () => {
  assert.equal(purchasePaid("full", 18000, null), 18000);
  assert.equal(purchasePaid("none", 18000, 500), 0);
  assert.equal(purchasePaid("part", 18000, 10000), 10000);
  for (const bad of [null, -1, 18001, NaN]) assert.equal(purchasePaid("part", 18000, bad), null);
});

test("older purchases without a paid amount owe nothing", () => {
  assert.equal(purchaseOwed({ total_cost: 700, paid_amount: null }), 0);
  assert.equal(purchaseOwed({ total_cost: null, paid_amount: null }), 0);
  assert.equal(purchaseOwed({ total_cost: 0.3, paid_amount: 0.1 }), 0.2);
});

test("the account runs from the opening due, and overpaying becomes an advance", () => {
  const lines = supplierStatement(
    2000,
    [buy("a", "2026-12-10", 15000, 0), buy("b", "2026-12-24", 18000, 10000), buy("old", "2026-12-01", 900, null)],
    [pay("p1", "2026-12-15", 5000), pay("p2", "2026-12-24", 25000)],
  );
  assert.deepEqual(lines.map((l) => [l.id, l.balance]), [["old", 2000], ["a", 17000], ["p1", 12000], ["b", 20000], ["p2", -5000]]);
});
