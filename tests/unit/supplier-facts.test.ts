import assert from "node:assert/strict";
import { test } from "node:test";
import { supplierFacts, type SupplierMove } from "../../src/lib/suppliers.ts";

const range = { until: "2027-01-07", monthStart: "2026-12-01" };
const move = (x: Partial<SupplierMove>): SupplierMove => ({ id: "m", supplier_id: "s", move_type: "purchase", move_date: "2026-12-10", total_cost: 1000, paid_amount: 0, due_date: null, kind: "feed", ...x });

test("a supplier belongs to what was bought from them, both when both", () => {
  assert.deepEqual(supplierFacts(0, [], range), { groups: [], soon: 0, bought: 0 });
  assert.deepEqual(supplierFacts(0, [move({ kind: "vaccine" }), move({ kind: "supplement" }), move({ kind: "medicine" })], range).groups, ["feed", "medicine"]);
});

test("to pay soon: only what is still owed, with a day to pay by; late ones too", () => {
  const moves = [move({ id: "a", due_date: "2026-12-20" }), move({ id: "b", move_date: "2026-12-15", due_date: "2027-01-05" }), move({ id: "c", move_date: "2026-12-20", due_date: "2027-02-01" }), move({ id: "d", move_date: "2026-12-21" })];
  assert.equal(supplierFacts(4000, moves, range).soon, 2000);
  // 1500 paid since: payments clear the oldest first.
  assert.equal(supplierFacts(2500, moves, range).soon, 500);
  assert.equal(supplierFacts(0, moves, range).soon, 0);
});

test("bought this month, less what went back", () => {
  assert.equal(supplierFacts(0, [move({}), move({ move_date: "2026-11-30" }), move({ move_type: "return", total_cost: 200.5 })], range).bought, 799.5);
});
