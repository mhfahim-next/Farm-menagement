import assert from "node:assert/strict";
import { attachment } from "../../src/lib/csv.ts";
import { test } from "node:test";
import { breedingAlerts, dryCowIds, reproStatus, type BreedingEventLite } from "../../src/lib/breeding.ts";
import { pregnancyBoard } from "../../src/lib/pregnancy.ts";
import { salaryIn, staffLedger } from "../../src/lib/staff.ts";

const ev = (event_type: BreedingEventLite["event_type"], event_date: string, result: string | null = null, expected: string | null = null): BreedingEventLite => ({ event_type, event_date, result, expected_calving_date: expected });

test("an uncertain pregnancy check keeps her inseminated, with a new check due", () => {
  const s = reproStatus([ev("insemination", "2026-10-01"), ev("pregnancy_check", "2026-11-15", "uncertain")], "2026-11-20");
  assert.equal(s.state, "inseminated");
  assert.equal(s.pregnancyCheckDue, "2026-11-29");
  assert.equal(breedingAlerts(s, "2026-11-27")[0]?.kind, "pregnancy_check");
  // A heat after it means she did not hold; a negative check too.
  assert.equal(reproStatus([ev("insemination", "2026-10-01"), ev("pregnancy_check", "2026-11-15", "uncertain"), ev("heat", "2026-11-18")], "2026-11-20").state, "open");
  assert.equal(reproStatus([ev("insemination", "2026-10-01"), ev("pregnancy_check", "2026-11-15", "negative")], "2026-11-20").state, "open");
});

test("a positive check without a recorded service means pregnant", () => {
  const s = reproStatus([ev("pregnancy_check", "2026-11-15", "positive")], "2026-11-20");
  assert.equal(s.state, "pregnant");
  assert.equal(s.expectedCalving, null);
  const dated = reproStatus([ev("pregnancy_check", "2026-11-15", "positive", "2027-03-01")], "2026-11-20");
  assert.equal(dated.expectedCalving, "2027-03-01");
  assert.equal(pregnancyBoard([{ tag_number: "1", status: s }, { tag_number: "2", status: dated }], "2026-11-20", () => 283).length, 1);
  // The check before the last calving says nothing about now.
  assert.equal(reproStatus([ev("pregnancy_check", "2026-05-01", "positive"), ev("calving", "2026-11-01")], "2026-11-20").state, "open");
});

test("a raise leaves the months before it as they were", () => {
  const history = [{ until: "2026-10", amount: 8000 }, { until: "2026-12", amount: 10000 }];
  assert.equal(salaryIn("2026-09", 12000, history), 8000);
  assert.equal(salaryIn("2026-11", 12000, history), 10000);
  assert.equal(salaryIn("2026-12", 12000, history), 12000);
  const l = staffLedger({ monthlySalary: 12000, salaryHistory: history, start: "2026-09", today: "2026-12-27", joinDate: "2026-01-01", absences: [], payments: [] });
  assert.deepEqual(l.months.map((m) => m.earned), [8000, 10000, 10000, 12000]);
  assert.equal(staffLedger({ monthlySalary: 12000, start: "2026-11", today: "2026-12-27", joinDate: "2026-01-01", absences: [], payments: [] }).balance, 24000);
});

test("a dried-off cow is left off the milking sheet until she calves", () => {
  const e = (cattle_id: string, event_type: string, event_date: string) => ({ cattle_id, event_type, event_date });
  const events = [e("a", "calving", "2026-01-10"), e("a", "dry_off", "2026-11-01"), e("a", "calving", "2026-12-20"), e("b", "dry_off", "2026-11-01"), e("c", "insemination", "2026-11-01")];
  assert.deepEqual([...dryCowIds(events, "2026-11-01")], []);
  assert.deepEqual([...dryCowIds(events, "2026-11-02")], ["a", "b"]);
  assert.deepEqual([...dryCowIds(events, "2026-12-20")], ["b"]);
  assert.deepEqual([...dryCowIds([], "2026-12-20")], []);
});

test("a report downloads for a farm with a Bangla name", () => {
  const name = "farmflows-সবুজ-খামার-sales-2026-12-28.csv";
  const value = attachment(name);
  assert.equal(new Headers({ "Content-Disposition": value }).get("content-disposition"), value);
  assert.match(value, /filename="farmflows-sales-2026-12-28\.csv"/);
  assert.equal(decodeURIComponent(value.split("filename*=UTF-8''")[1]), name);
});
