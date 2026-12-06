import { strict as assert } from "node:assert";
import { test } from "node:test";
import { reproStatus, type BreedingEventLite } from "../../src/lib/breeding.ts";
import { pregnancyBoard, pregnancyProgress } from "../../src/lib/pregnancy.ts";

test("days pregnant, due date and days left from the AI date (283 days)", () => {
  const p = pregnancyProgress({ serviceDate: "2026-06-01", gestationDays: 283, today: "2026-09-01" });
  assert.equal(p.daysPregnant, 92);
  assert.equal(p.expectedCalving, "2027-03-11");
  assert.equal(p.daysLeft, 191);
  assert.equal(p.daysPregnant + p.daysLeft, 283);
  assert.equal(p.trimester, 1);
  assert.equal(p.stage, "early");
  assert.equal(p.percent, 33);
});

test("trimesters split gestation into thirds", () => {
  const at = (today: string) => pregnancyProgress({ serviceDate: "2026-01-01", gestationDays: 283, today });
  assert.equal(at("2026-01-01").trimester, 1); // day 0
  assert.equal(at("2026-04-06").trimester, 2); // day 95
  assert.equal(at("2026-04-06").stage, "mid");
  assert.equal(at("2026-07-10").trimester, 3); // day 190
  assert.equal(at("2026-07-10").stage, "late");
});

test("due soon within 21 days, overdue after the date", () => {
  const base = { serviceDate: "2026-01-01", gestationDays: 283 }; // due 2026-10-11
  assert.equal(pregnancyProgress({ ...base, today: "2026-09-19" }).stage, "late"); // 22 left
  assert.equal(pregnancyProgress({ ...base, today: "2026-09-20" }).stage, "due_soon"); // 21 left
  assert.equal(pregnancyProgress({ ...base, today: "2026-10-11" }).daysLeft, 0);
  const over = pregnancyProgress({ ...base, today: "2026-10-14" });
  assert.equal(over.stage, "overdue");
  assert.equal(over.daysLeft, -3);
  assert.equal(over.percent, 100);
});

test("a stored expected calving date wins over the default gestation", () => {
  const p = pregnancyProgress({ serviceDate: "2026-01-01", expectedCalving: "2026-10-01", gestationDays: 283, today: "2026-02-01" });
  assert.equal(p.expectedCalving, "2026-10-01");
  assert.equal(p.daysPregnant, 31);
  assert.equal(p.daysLeft, 242);
});

test("goat gestation (150 days)", () => {
  const p = pregnancyProgress({ serviceDate: "2026-11-01", gestationDays: 150, today: "2026-12-04" });
  assert.equal(p.expectedCalving, "2027-03-31");
  assert.equal(p.daysPregnant, 33);
  assert.equal(p.daysLeft, 117);
});

test("board keeps only pregnant animals, soonest due first", () => {
  const today = "2026-12-04";
  const ev = (event_type: BreedingEventLite["event_type"], event_date: string, result: string | null = null): BreedingEventLite => ({
    event_type,
    event_date,
    result,
    expected_calving_date: null,
  });
  const animal = (tag_number: string, species: string, events: BreedingEventLite[]) => ({
    tag_number,
    species,
    status: reproStatus(events, today, { gestationDays: species === "goat" ? 150 : 283 }),
  });
  const board = pregnancyBoard(
    [
      animal("C-2", "cattle", [ev("insemination", "2026-05-01"), ev("pregnancy_check", "2026-06-15", "positive")]),
      animal("C-1", "cattle", [ev("insemination", "2026-03-01"), ev("pregnancy_check", "2026-04-15", "positive")]),
      animal("C-3", "cattle", [ev("insemination", "2026-11-20")]), // not checked yet
      animal("C-4", "cattle", [ev("insemination", "2026-04-01"), ev("pregnancy_check", "2026-05-15", "negative")]),
      animal("G-1", "goat", [ev("insemination", "2026-10-01"), ev("pregnancy_check", "2026-11-10", "positive")]),
    ],
    today,
    (a) => (a.species === "goat" ? 150 : 283),
  );
  assert.deepEqual(
    board.map((a) => [a.tag_number, a.pregnancy.expectedCalving]),
    [
      ["C-1", "2026-12-09"],
      ["C-2", "2027-02-08"],
      ["G-1", "2027-02-28"],
    ],
  );
  assert.equal(board[0].pregnancy.stage, "due_soon");
});
