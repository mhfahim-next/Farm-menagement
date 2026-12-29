// Quick filters for the animals list: milking, pregnant, young stock, males.
import type { OptionRow } from "./options";
import { optionsOf } from "./options";

export const ANIMAL_FILTERS = ["any", "milking", "pregnant", "young", "male"] as const;
export type AnimalFilter = (typeof ANIMAL_FILTERS)[number];

/** Young stock types (not yet bred / not yet adult). */
export const YOUNG_CATEGORIES = ["heifer", "doeling", "buckling", "ewe_lamb", "ram_lamb"];

type Lite = { id: string; category: string; sex: string | null; date_of_birth: string | null };

export type FilterContext = { milking: string[]; males: string[]; pregnant: Set<string>; /** Dried off: not milked now. */ dry?: Set<string>; today: string };

/** Animal types marked male in the admin list (bull, buck, ram…). */
export const maleCategories = (rows: OptionRow[] | null) =>
  optionsOf(rows, "cattle_category")
    .filter((o) => o.meta?.sex === "male")
    .map((o) => o.value);

/** Under a year old, from the date of birth. */
function underAYear(dob: string | null, today: string) {
  if (!dob) return false;
  const born = Date.parse(`${dob}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(born) && now - born < 365 * 86_400_000;
}

export function matchesFilter(a: Lite, f: AnimalFilter, c: FilterContext) {
  switch (f) {
    case "milking":
      return c.milking.includes(a.category) && !c.dry?.has(a.id);
    case "pregnant":
      return c.pregnant.has(a.id);
    case "young":
      return YOUNG_CATEGORIES.includes(a.category) || underAYear(a.date_of_birth, c.today);
    case "male":
      return a.sex === "male" || c.males.includes(a.category);
    default:
      return true;
  }
}
