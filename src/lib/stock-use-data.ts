import "server-only";
import type { FarmContext } from "@/lib/auth";
import { usedDays, type Price } from "@/lib/feed-day";
import { today } from "@/lib/format";
import type { StockItem } from "@/lib/trade";

type Ctx = Pick<FarmContext, "supabase" | "farm">;

/** Tells items that came into use less than 30 days ago apart, so "how long it lasts" is not too rosy for them. */
export async function withUsedDays<T extends StockItem>({ supabase, farm }: Ctx, items: T[]): Promise<T[]> {
  const used = items.filter((i) => Number(i.used_30d) > 0).map((i) => i.id);
  if (used.length === 0) return items;
  const uses = () => supabase.from("inventory_moves").select("id, item_id, move_date").eq("farm_id", farm.id).eq("move_type", "use");
  const recent = await uses().gte("move_date", today(-29));
  if (recent.error) throw new Error(recent.error.message);
  const first = new Map<string, string>();
  for (const m of recent.data) if (!first.has(m.item_id) || m.move_date < first.get(m.item_id)!) first.set(m.item_id, m.move_date);
  // Used in the first days of the 30 already: nothing to look up.
  const unsure = used.filter((id) => (first.get(id) ?? "") > today(-27));
  if (unsure.length === 0) return items;
  const older = await uses().in("item_id", unsure).lt("move_date", today(-29)).gte("move_date", today(-120));
  if (older.error) throw new Error(older.error.message);
  const old = new Set(older.data.map((m) => m.item_id as string));
  const fresh = new Set(unsure.filter((id) => !old.has(id)));
  return items.map((i) => (fresh.has(i.id) ? { ...i, used_days: usedDays(first.get(i.id)!, today()) } : i));
}

/** Every price paid for each item, the oldest first; purchases without a price are left out. */
export async function loadPrices({ supabase, farm }: Ctx): Promise<Map<string, Price[]>> {
  const { data, error } = await supabase
    .from("inventory_moves")
    .select("id, item_id, move_date, quantity, total_cost")
    .eq("farm_id", farm.id)
    .eq("move_type", "purchase")
    .gt("total_cost", 0)
    .order("move_date")
    .order("created_at");
  if (error) throw new Error(error.message);
  const out = new Map<string, Price[]>();
  for (const m of data) out.set(m.item_id, [...(out.get(m.item_id) ?? []), { day: m.move_date, price: Number(m.total_cost) / Number(m.quantity) }]);
  return out;
}
