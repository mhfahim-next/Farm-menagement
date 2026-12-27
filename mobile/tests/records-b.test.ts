import { payroll } from "@/lib/staff";
import { daysLeft, staffEntry, staffPayEntry, stockItemEntry, stockMoveEntry, purchaseEntries, supplierEntry } from "@/lib/records";

const today = "2026-10-27";
const mv = (x: Partial<Parameters<typeof stockMoveEntry>[0]>) =>
  stockMoveEntry({ type: "use", date: today, qty: "10", counted: "", onHand: 0, module: "dairy", flockId: null, notes: "", ...x }, today);

test("stock items and moves", () => {
  const i = stockItemEntry({ name: " Wheat bran ", kind: "feed", unit: "bag", unitKg: "37", module: "dairy", lowStock: "5", notes: "" });
  expect(i.ok && i.entry).toEqual({ name: "Wheat bran", kind: "feed", unit: "bag", unit_kg: 37, module: "dairy", low_stock: 5, notes: null });
  expect(stockItemEntry({ name: "", kind: "feed", unit: "kg", unitKg: "", module: "", lowStock: "", notes: "" })).toEqual({ ok: false, error: "stock.err.name" });
  const use = mv({ type: "use", qty: "2", flockId: "f" });
  expect(use.ok && use.entry && [use.entry.quantity, use.entry.module, use.entry.flock_id, use.entry.total_cost]).toEqual([2, "dairy", "f", null]);
  const count = mv({ type: "adjust", counted: "7.5", onHand: 8 });
  expect(count.ok && count.entry?.quantity).toBe(-0.5);
  expect(mv({ type: "adjust", counted: "8", onHand: 8 })).toEqual({ ok: true, entry: null });
  expect(mv({ qty: "0" })).toEqual({ ok: false, error: "sale.err.qty" });
  expect(daysLeft(10, 30)).toBe(10);
  expect(daysLeft(10, 0)).toBeNull();
});

test("staff and pay", () => {
  const s = staffEntry({ name: " Karim ", phone: "", position: "Milker", module: "dairy", salary: "১২০০০", joinDate: "", notes: "" }, today);
  expect(s.ok && s.entry).toEqual({ name: "Karim", phone: null, position: "Milker", module: "dairy", monthly_salary: 12000, join_date: today, notes: null });
  expect(staffEntry({ name: "", phone: "", position: "", module: "", salary: "", joinDate: "", notes: "" }, today)).toEqual({ ok: false, error: "staff.err.name" });
  expect(staffPayEntry({ month: "2026-10", type: "advance", amount: "2000", paidOn: today, note: "" }, today)).toEqual({
    ok: true, entry: { pay_month: "2026-10-01", pay_type: "advance", amount: 2000, paid_on: today, note: null },
  });
  expect(staffPayEntry({ month: "2026-13", type: "salary", amount: "1", paidOn: today, note: "" }, today)).toEqual({ ok: false, error: "staff.err.month" });
  const p = payroll(12000, "2026-11", [{ status: "absent" }, { status: "half_day" }, { status: "leave" }], [{ pay_type: "advance", amount: 5000 }]);
  expect([p.deduction, p.payable, p.paid, p.balance]).toEqual([600, 11400, 5000, 6400]);
});

const rahim = { id: "s", name: "Rahim Feeds" };
const line = { itemId: "a", qty: "10", price: "50", amount: "", expiry: "" };
const buy = (x: Partial<Parameters<typeof purchaseEntries>[0]>) =>
  purchaseEntries({ date: today, lines: [line], mode: "full", paid: "", supplier: null, dueDate: "", notes: "", photoPath: null, ...x }, today);

test("purchases: several items share what was paid, the rest is owed", () => {
  const two = buy({ lines: [line, { ...line, itemId: "b", qty: "2", price: "", amount: "300", expiry: "2027-01-01" }], mode: "part", paid: "৬০০", supplier: rahim, dueDate: "2026-11-05" });
  expect(two.ok && two.rows.map((r) => [r.total_cost, r.paid_amount, r.due_date, r.expiry_date])).toEqual([
    [500, 500, null, null],
    [300, 100, "2026-11-05", "2027-01-01"],
  ]);
  const cash = buy({});
  expect(cash.ok && [cash.rows[0].total_cost, cash.rows[0].paid_amount, cash.rows[0].supplier_id]).toEqual([500, null, null]);
  expect(buy({ mode: "none" })).toEqual({ ok: false, error: "sup.errNeeded" });
  expect(buy({ mode: "part", paid: "501", supplier: rahim })).toEqual({ ok: false, error: "sup.errPaid" });
  expect(buy({ mode: "none", supplier: rahim, lines: [{ ...line, price: "" }] })).toEqual({ ok: false, error: "sup.err.price" });
  expect(buy({ lines: [{ ...line, itemId: "" }] })).toEqual({ ok: false, error: "stock.err.item" });
});

test("returns: off the due, or money back", () => {
  const credit = mv({ type: "return", qty: "2", amount: "100", refund: "credit", supplier: rahim });
  expect(credit.ok && credit.entry && [credit.entry.move_type, credit.entry.total_cost, credit.entry.paid_amount, credit.entry.supplier_id]).toEqual(["return", 100, 0, "s"]);
  const cash = mv({ type: "return", qty: "2", amount: "100", refund: "cash", supplier: rahim });
  expect(cash.ok && cash.entry?.paid_amount).toBe(100);
  expect(mv({ type: "return", qty: "2", amount: "", refund: "credit", supplier: rahim })).toEqual({ ok: false, error: "stock.errReturnValue" });
  expect(mv({ type: "return", qty: "2", amount: "100", refund: "credit" })).toEqual({ ok: false, error: "sup.errPick" });
});

test("a supplier's opening due may be an advance", () => {
  const s = supplierEntry({ name: " Rahim ", phone: "", opening: "-৫০০", notes: "" });
  expect(s.ok && s.entry).toEqual({ name: "Rahim", phone: null, opening_due: -500, notes: null });
  expect(supplierEntry({ name: "", phone: "", opening: "", notes: "" })).toEqual({ ok: false, error: "sup.errName" });
});
