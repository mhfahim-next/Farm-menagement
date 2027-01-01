import assert from "node:assert/strict";
import { test } from "node:test";
import { readReceipt } from "../../src/lib/expense-receipt.ts";
import { expenseEditHref } from "../../src/lib/finance.ts";

const fd = (pairs: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of pairs) f.append(k, v);
  return f;
};
const names = { i1: { name: "Bran", unit: "kg" }, a1: { name: "C-101" }, a2: { name: "C-102" }, w1: { name: "Rafiq" } };

test("receipt of a purchase: lines, total and what stays due", () => {
  const lines = JSON.stringify([{ item: "i1", qty: "50", rate: "45", amount: 2250 }, { item: "new-item", name: "Hay", unit: "bag", qty: "2", rate: "", amount: "300.5" }]);
  const r = readReceipt("stock", fd([["lines", lines], ["move_date", "2026-12-30"], ["pay_mode", "part"], ["paid_amount", "1000"], ["account", "bank"]]), names);
  assert.deepEqual(r, { date: "2026-12-30", lines: [{ name: "Bran", qty: 50, unit: "kg", amount: 2250 }, { name: "Hay", qty: 2, unit: "bag", amount: 300.5 }], total: 2550.5, due: 1550.5, bank: true });
  assert.equal(readReceipt("stock", fd([["lines", lines], ["pay_mode", "none"]]), names).due, 2550.5);
  assert.equal(readReceipt("stock", fd([["lines", lines]]), names).due, 0);
});

test("receipt of an untouched form is empty, never NaN", () => {
  const empty = JSON.stringify([{ item: "", qty: "", rate: "", amount: "" }]);
  for (const kind of ["stock", "animals", "flock", "breeding", "labour", "plain"] as const) {
    const r = readReceipt(kind, fd([["lines", empty]]), names);
    assert.deepEqual([r.lines, r.total, r.due], [[], 0, 0], kind);
  }
});

test("treatment costs count once for every animal; it is always cash", () => {
  const r = readReceipt("animals", fd([["cattle_id", "a1"], ["cattle_id", "a2"], ["product", "Saline"], ["cost", "250"], ["record_date", "2026-12-31"], ["account", "bank"]]), names);
  assert.deepEqual([r.lines.map((l) => l.name), r.total, r.bank], [["Saline", "C-101", "C-102"], 500, false]);
  assert.deepEqual(readReceipt("labour", fd([["staff_id", "w1"], ["amount", "700"]]), names).lines, [{ name: "Rafiq" }]);
});

test("each expense in the list opens the page that corrects exactly it", () => {
  const href = (source: Parameters<typeof expenseEditHref>[0]["source"]) => expenseEditHref({ source, source_id: "x", ref_id: "r" });
  assert.equal(href("manual"), "/dashboard/finance/x/edit?from=expenses");
  assert.equal(href("inventory"), "/dashboard/inventory/edit/x?from=expenses");
  assert.equal(href("salary"), "/dashboard/staff/payment/x?from=expenses");
  assert.equal(href("health"), "/dashboard/health/x/edit?from=expenses");
  assert.equal(href("sale"), null);
});
