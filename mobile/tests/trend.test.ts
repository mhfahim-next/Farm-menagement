import { pctChange, sameDaysLastMonth, weekChange } from "../src/lib/trend";

const days = (vals: number[]) => vals.map((value, i) => ({ date: `d${i}`, value }));

test("week change compares the last 7 days with the 7 before", () => {
  const c = weekChange(days([1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2]));
  expect(c).toEqual({ now: 14, before: 7, pct: 100 });
});

test("no change shown when the week before was empty", () => {
  expect(weekChange(days([0, 0, 0, 0, 0, 0, 0, 5, 5, 5, 5, 5, 5, 5])).pct).toBeNull();
  expect(pctChange(80, 100)).toBe(-20);
});

test("same days last month stop at that month's end", () => {
  expect(sameDaysLastMonth("2026-12-05")).toEqual({ from: "2026-11-01", to: "2026-11-05" });
  expect(sameDaysLastMonth("2026-03-31")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  expect(sameDaysLastMonth("2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-15" });
});
