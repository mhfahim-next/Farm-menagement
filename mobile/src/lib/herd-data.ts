// Pregnancy tracker and feed plan data for the app: the same reads and maths as
// the website's breeding-data.ts / feed-data.ts, using the copied pure helpers.
import {
  DEFAULT_BREEDING_RULES,
  GOAT_GESTATION_DAYS,
  SHEEP_GESTATION_DAYS,
  daysBetween,
  reproStatus,
  rulesForSpecies,
  type BreedingEventLite,
  type BreedingRules,
  type ReproStatus,
} from "./breeding";
import { feedPlan, feedRule, feedTotals, type FeedPlan, type FeedRule } from "./feed-plan";
import { pregnancyBoard, type PregnancyProgress } from "./pregnancy";
import { supabase } from "./supabase";

export type HerdCow = { id: string; tag_number: string; name: string | null; category: string; species: string | null; status: ReproStatus };

/** "2026-12-05" minus `days` days. */
const minus = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

async function breedingRules() {
  const { data } = await supabase
    .from("system_settings")
    .select("pregnancy_check_days, gestation_days, heat_cycle_days, dry_off_days, voluntary_wait_days, goat_gestation_days, sheep_gestation_days")
    .eq("id", 1)
    .maybeSingle();
  const cattle: BreedingRules = {
    pregnancyCheckDays: data?.pregnancy_check_days ?? DEFAULT_BREEDING_RULES.pregnancyCheckDays,
    gestationDays: data?.gestation_days ?? DEFAULT_BREEDING_RULES.gestationDays,
    heatCycleDays: data?.heat_cycle_days ?? DEFAULT_BREEDING_RULES.heatCycleDays,
    dryOffDays: data?.dry_off_days ?? DEFAULT_BREEDING_RULES.dryOffDays,
    voluntaryWaitDays: data?.voluntary_wait_days ?? DEFAULT_BREEDING_RULES.voluntaryWaitDays,
  };
  const small = { goatGestationDays: data?.goat_gestation_days ?? GOAT_GESTATION_DAYS, sheepGestationDays: data?.sheep_gestation_days ?? SHEEP_GESTATION_DAYS };
  return (species?: string | null) => rulesForSpecies(cattle, species, small);
}

/** Every breeding-age female with where she is in her cycle. */
async function herd(farmId: string, today: string) {
  const [rulesFor, cows, events] = await Promise.all([
    breedingRules(),
    supabase.from("cattle").select("id, tag_number, name, category, species").eq("farm_id", farmId).eq("status", "active").eq("sex", "female").is("deleted_at", null).order("tag_number"),
    supabase
      .from("breeding_events")
      .select("cattle_id, event_type, event_date, event_time, result, expected_calving_date, created_at")
      .eq("farm_id", farmId)
      .order("event_date", { ascending: false }),
  ]);
  if (cows.error) throw new Error(cows.error.message);
  if (events.error) throw new Error(events.error.message);
  const byCow = new Map<string, BreedingEventLite[]>();
  for (const e of (events.data ?? []) as (BreedingEventLite & { cattle_id: string })[]) byCow.set(e.cattle_id, [...(byCow.get(e.cattle_id) ?? []), e]);
  const list: HerdCow[] = (cows.data ?? []).map((c) => ({ ...c, status: reproStatus(byCow.get(c.id) ?? [], today, rulesFor(c.species)) }));
  return { cows: list, rulesFor };
}

export type PregnancyData = {
  board: (HerdCow & { pregnancy: PregnancyProgress })[];
  cowGestation: number;
  goatGestation: number;
};

export async function fetchPregnancy(farmId: string, today: string): Promise<PregnancyData> {
  const { cows, rulesFor } = await herd(farmId, today);
  return {
    board: pregnancyBoard(cows, today, (c) => rulesFor(c.species).gestationDays),
    cowGestation: rulesFor("cattle").gestationDays,
    goatGestation: rulesFor("goat").gestationDays,
  };
}

export type FeedRow = { id: string; tag_number: string; name: string | null; category: string | null; daysToCalving: number | null; plan: FeedPlan };
export type FeedData = { rule: FeedRule; rows: FeedRow[]; totals: ReturnType<typeof feedTotals> };

/** Today's feed for every active cattle animal, from the farm's own rule (as on the website). */
export async function fetchFeed(farmId: string, today: string): Promise<FeedData> {
  const [ruleRes, cattleRes, weightRes, milkRes, { cows }] = await Promise.all([
    supabase.from("feed_settings").select("rule").eq("farm_id", farmId).maybeSingle(),
    supabase.from("cattle").select("id, tag_number, name, category, is_fattening").eq("farm_id", farmId).eq("species", "cattle").eq("status", "active").is("deleted_at", null).order("tag_number"),
    supabase.from("cattle_latest_weight").select("cattle_id, weight_kg").eq("farm_id", farmId),
    supabase.from("milk_records").select("cattle_id, record_date, quantity_liters").eq("farm_id", farmId).gte("record_date", minus(today, 6)).lte("record_date", today),
    herd(farmId, today),
  ]);
  if (cattleRes.error) throw new Error(cattleRes.error.message);
  const rule = feedRule(ruleRes.data?.rule);
  const weight = new Map((weightRes.data ?? []).map((w) => [w.cattle_id as string, Number(w.weight_kg)]));
  // Average litres a day over the days she was milked this week.
  const milk = new Map<string, { litres: number; days: Set<string> }>();
  for (const m of milkRes.data ?? []) {
    const x = milk.get(m.cattle_id) ?? { litres: 0, days: new Set<string>() };
    x.litres += Number(m.quantity_liters);
    x.days.add(m.record_date);
    milk.set(m.cattle_id, x);
  }
  const calving = new Map(cows.filter((c) => c.status.expectedCalving).map((c) => [c.id, daysBetween(today, c.status.expectedCalving as string)]));
  const rows: FeedRow[] = (cattleRes.data ?? []).map((c) => {
    const m = milk.get(c.id);
    const daysToCalving = calving.get(c.id) ?? null;
    return {
      id: c.id,
      tag_number: c.tag_number,
      name: c.name,
      category: c.category,
      daysToCalving,
      plan: feedPlan({ category: c.category, weightKg: weight.get(c.id) ?? null, milkL: m ? m.litres / m.days.size : 0, isFattening: c.is_fattening, daysToCalving }, rule),
    };
  });
  return { rule, rows, totals: feedTotals(rows.map((r) => r.plan)) };
}
