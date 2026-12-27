// Copied from the website (src/lib/feed-stock.ts) so both give the same numbers; change both together.
// Taking the cattle's daily feed off the stock: which stock item is which part
// of the feed, and how much of each is needed. Pure helpers, unit tested.
import type { ItemUnit } from "./trade";

export const FEED_PARTS = ["concentrate", "straw", "green"] as const;
export type FeedPart = (typeof FEED_PARTS)[number];
/** `share`: how much of that part this item makes up, in percent. */
export type FeedLink = { item_id: string; part: FeedPart; share: number };
export type FeedStockItem = { id: string; name: string; unit: ItemUnit; unit_kg: number | null; on_hand: number };
export type FeedUse = { item: FeedStockItem; part: FeedPart; share: number; /** Needed today, in the item's own unit. */ need: number; /** What can be taken: never more than there is. */ take: number };

/** The saved list, with anything unreadable dropped. */
export function feedLinks(saved: unknown): FeedLink[] {
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((x) => {
    const share = Number(x?.share);
    return typeof x?.item_id === "string" && (FEED_PARTS as readonly string[]).includes(x?.part) && share > 0 && share <= 100 ? [{ item_id: x.item_id, part: x.part, share }] : [];
  });
}

/** Kilograms in one unit, or null when the item can't be counted in kg. */
export const kgPerUnit = (i: Pick<FeedStockItem, "unit" | "unit_kg">) => (i.unit === "kg" ? 1 : i.unit_kg && Number(i.unit_kg) > 0 ? Number(i.unit_kg) : null);

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** One day's feed from the stock. */
export function feedUse(links: FeedLink[], totals: { concentrateKg: number; strawKg: number; greenKg: number }, items: FeedStockItem[]): FeedUse[] {
  const kg: Record<FeedPart, number> = { concentrate: totals.concentrateKg, straw: totals.strawKg, green: totals.greenKg };
  return links.flatMap((l) => {
    const item = items.find((i) => i.id === l.item_id);
    const per = item && kgPerUnit(item);
    if (!item || !per) return [];
    const need = r3((kg[l.part] * l.share) / 100 / per);
    if (need <= 0) return [];
    return [{ item, part: l.part, share: l.share, need, take: r3(Math.max(0, Math.min(need, Number(item.on_hand)))) }];
  });
}

/** Days the daily job still has to do: after the last one done, up to today, at most three (a missed run or two). */
export function daysToTake(lastDay: string | null, today: string): string[] {
  const out: string[] = [];
  for (let back = 2; back >= 0; back--) {
    const d = new Date(Date.parse(today) - back * 86_400_000).toISOString().slice(0, 10);
    if (lastDay ? d > lastDay : d === today) out.push(d);
  }
  return out;
}
