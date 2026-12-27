import { test } from "node:test";
import assert from "node:assert/strict";
import { ledgerStart, staffLedger } from "../../src/lib/staff.ts";

const base = { monthlySalary: 12000, joinDate: "2026-01-01", today: "2026-12-13", absences: [], payments: [] };

test("an unpaid balance carries into the next month", () => {
  const l = staffLedger({
    ...base,
    start: "2026-10",
    opening: -1000,
    absences: [{ att_date: "2026-11-04", status: "absent" }],
    payments: [
      { pay_month: "2026-10-01", pay_type: "salary", amount: 10000 },
      { pay_month: "2026-11-01", pay_type: "salary", amount: 12000 },
      { pay_month: "2026-12-01", pay_type: "advance", amount: 3000 },
      { pay_month: "2026-12-01", pay_type: "bonus", amount: 500 },
    ],
  });
  assert.deepEqual(l.months.map((m) => m.closing), [1000, 600, 9600]);
  assert.equal(l.months[1].earned, 11600);
  assert.equal(l.months[2].bonus, 500);
  assert.equal(l.balance, 9600);
  assert.equal(l.months[2].current, true);
});

test("a big advance shows as money the worker owes (negative)", () => {
  const l = staffLedger({ ...base, start: "2026-12", payments: [{ pay_month: "2026-12-01", pay_type: "advance", amount: 15000 }] });
  assert.equal(l.balance, -3000);
});

test("joining and leaving part-way through a month pay only those days", () => {
  const joined = staffLedger({ ...base, joinDate: "2026-11-16", start: "2026-11", monthlySalary: 15000 });
  assert.equal(joined.months[0].earned, 7500); // 15 of 30 days
  const left = staffLedger({ ...base, start: "2026-09", leftDate: "2026-10-10", monthlySalary: 31000 });
  assert.deepEqual(left.months.map((m) => m.month), ["2026-09", "2026-10"]);
  assert.equal(left.months[1].earned, 10000); // 10 of 31 days
});

test("money noted for a later month shows in the last row", () => {
  const l = staffLedger({ ...base, start: "2026-12", payments: [{ pay_month: "2027-01-01", pay_type: "advance", amount: 2000 }] });
  assert.equal(l.months.length, 1);
  assert.equal(l.balance, 10000);
});

test("the account starts at the first payment, never before joining", () => {
  assert.equal(ledgerStart({ joinDate: "2024-01-05", firstPayMonth: "2026-08-01", today: "2026-12-13" }), "2026-08");
  assert.equal(ledgerStart({ joinDate: "2024-01-05", today: "2026-12-13" }), "2026-12");
  assert.equal(ledgerStart({ chosen: "2025-01-01", joinDate: "2025-06-10", today: "2026-12-13" }), "2025-06");
});
