import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadFeedPlans } from "@/lib/feed-data";
import { daysToTake, feedLinks, feedUse, type FeedStockItem, type FeedUse } from "@/lib/feed-stock";
import { today } from "@/lib/format";
import { keepsCattle } from "@/lib/modules";
import { serviceClient } from "@/lib/supabase/service";
import type { Farm } from "@/lib/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Totals = Parameters<typeof feedUse>[1];

/** The farm's feed items, how they are used, and what today's feed would take. */
export async function loadFeedStock(db: Db, farmId: string, totals: Totals) {
  const [{ data: set }, { data: items }, { data: taken }] = await Promise.all([
    db.from("cattle_feed_stock").select("links, auto, approved_at, last_day").eq("farm_id", farmId).maybeSingle(),
    db.from("inventory_stock").select("id, name, kind, unit, unit_kg, on_hand").eq("farm_id", farmId).eq("archived", false).in("kind", ["feed", "supplement"]).order("name"),
    db.from("inventory_moves").select("id, item_id, quantity, source").eq("farm_id", farmId).eq("move_date", today()).not("source", "is", null),
  ]);
  const links = feedLinks(set?.links);
  const stock = (items ?? []) as FeedStockItem[];
  return {
    links,
    auto: set?.auto === true,
    approvedAt: (set?.approved_at as string | null) ?? null,
    items: stock,
    uses: feedUse(links, totals, stock),
    taken: (taken ?? []) as { id: string; item_id: string; quantity: number; source: string }[],
  };
}

/**
 * Writes one day's feed as used. "done" also when that day already has it: a
 * day's feed is only ever taken once.
 */
export async function takeFeed(db: Db, farmId: string, day: string, uses: FeedUse[], source: "cattle_feed" | "cattle_feed_auto"): Promise<"done" | "already" | "nothing" | { error: { code?: string; message: string } }> {
  const { data: before, error: readError } = await db.from("inventory_moves").select("id").eq("farm_id", farmId).eq("move_date", day).not("source", "is", null).limit(1);
  if (readError) return { error: readError };
  if (before?.length) return "already";
  const rows = uses.filter((u) => u.take > 0).map((u) => ({ farm_id: farmId, item_id: u.item.id, move_date: day, move_type: "use", quantity: u.take, module: "dairy", source }));
  if (rows.length === 0) return "nothing";
  const { error } = await db.from("inventory_moves").insert(rows);
  if (error?.code === "23505") return "already";
  return error ? { error } : "done";
}

export type FeedJobResult = { farms: number; taken: number; failed: number };

/** The morning run: only farms whose owner allowed feed to be taken by itself. */
export async function runFeedJob(): Promise<FeedJobResult | { error: string }> {
  const db = serviceClient();
  if (!db) return { error: "SUPABASE_SERVICE_ROLE_KEY is not set." };
  const day = today();
  const result: FeedJobResult = { farms: 0, taken: 0, failed: 0 };
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("cattle_feed_stock").select("farm_id, last_day, farm:farms!inner(*)").eq("auto", true).order("farm_id").range(from, from + 499);
    if (error) return { error: error.message };
    const rows = (data ?? []) as unknown as { farm_id: string; last_day: string | null; farm: Farm & { suspended?: boolean } }[];
    for (const s of rows) {
      if (s.farm.suspended || !keepsCattle(s.farm)) continue;
      const days = daysToTake(s.last_day, day);
      if (days.length === 0) continue;
      result.farms++;
      try {
        const { totals } = await loadFeedPlans({ supabase: db as never, farm: s.farm as never });
        for (const d of days) {
          // Read again for each day: the day before has just been taken off.
          const { uses, auto } = await loadFeedStock(db, s.farm_id, totals);
          if (!auto) break;
          const r = await takeFeed(db, s.farm_id, d, uses, "cattle_feed_auto");
          if (typeof r === "object") throw new Error(r.error.message);
          if (r === "done") result.taken++;
          const { error: e } = await db.from("cattle_feed_stock").update({ last_day: d }).eq("farm_id", s.farm_id);
          if (e) throw new Error(e.message);
        }
      } catch (e) {
        console.error("Feed from stock failed:", s.farm_id, e instanceof Error ? e.message : e);
        result.failed++;
      }
    }
    if (rows.length < 500) break;
  }
  return result;
}
