import "server-only";
import type { FarmContext } from "@/lib/auth";
import { milkStockDays, type MilkMove, type MilkStockDay } from "./milk-stock";

export type MilkStock = { start: string; litres: number; days: MilkStockDay[]; now: number };

/** The farm's milk stock; null when it isn't started, undefined when the database doesn't have this part yet. */
export async function loadMilkStock({ supabase, farm }: Pick<FarmContext, "supabase" | "farm">): Promise<MilkStock | null | undefined> {
  const { data: open, error } = await supabase.from("milk_stock_openings").select("start_date, litres").eq("farm_id", farm.id).maybeSingle();
  if (error?.code === "PGRST205" || error?.code === "42P01") return undefined;
  if (error) throw new Error(error.message);
  if (!open) return null;
  const { data, error: e2 } = await supabase.from("milk_stock_days").select("day, made, sold, used, counted").eq("farm_id", farm.id).gte("day", open.start_date).order("day");
  if (e2) throw new Error(e2.message);
  const litres = Number(open.litres);
  const days = milkStockDays(litres, (data ?? []) as MilkMove[]);
  return { start: open.start_date as string, litres, days, now: days.length ? days[days.length - 1].closing : litres };
}
