import { matchesFilter, maleCategories } from "@/lib/animal-filters";
import type { OptionRow } from "@/lib/options";

const ctx = { milking: ["cow", "doe"], males: ["bull", "buck"], pregnant: new Set(["p1"]), today: "2026-12-05" };
const a = (over: Partial<{ id: string; category: string; sex: string | null; date_of_birth: string | null }>) => ({
  id: "x",
  category: "cow",
  sex: "female",
  date_of_birth: null,
  ...over,
});

test("milking: types marked milking", () => {
  expect(matchesFilter(a({ category: "cow" }), "milking", ctx)).toBe(true);
  expect(matchesFilter(a({ category: "heifer" }), "milking", ctx)).toBe(false);
});

test("pregnant: from the pregnancy list", () => {
  expect(matchesFilter(a({ id: "p1" }), "pregnant", ctx)).toBe(true);
  expect(matchesFilter(a({ id: "p2" }), "pregnant", ctx)).toBe(false);
});

test("young: young types, or born less than a year ago", () => {
  expect(matchesFilter(a({ category: "heifer" }), "young", ctx)).toBe(true);
  expect(matchesFilter(a({ category: "bull", date_of_birth: "2026-06-01" }), "young", ctx)).toBe(true);
  expect(matchesFilter(a({ category: "cow", date_of_birth: "2022-01-01" }), "young", ctx)).toBe(false);
});

test("male: by sex or by a male type", () => {
  expect(matchesFilter(a({ sex: "male", category: "wether" }), "male", ctx)).toBe(true);
  expect(matchesFilter(a({ sex: null, category: "buck" }), "male", ctx)).toBe(true);
  expect(matchesFilter(a({}), "male", ctx)).toBe(false);
});

test("any lets everything through", () => {
  expect(matchesFilter(a({}), "any", ctx)).toBe(true);
});

test("male types come from the admin list", () => {
  const row = (value: string, sex: string): OptionRow => ({ list_key: "cattle_category", value, label_en: value, label_bn: null, meta: { sex }, active: true, sort_order: 0 });
  expect(maleCategories([row("bull", "male"), row("cow", "female")])).toEqual(["bull"]);
});
