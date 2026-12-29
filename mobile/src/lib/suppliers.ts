// Suppliers, purchases and the feed taken from stock: what the screens read and
// the few writes that need the internet. Row-level security applies as elsewhere.
import * as WebBrowser from "expo-web-browser";
import { readView, useCached } from "./cache";
import type { StockMove } from "./data";
import { feedLinks, feedUse, type FeedLink, type FeedStockItem, type FeedUse } from "./feed-stock";
import { isOnline } from "./net";
import { pendingEntries } from "./outbox-store";
import { supabase } from "./supabase";
import type { Supplier, SupplierPayment } from "./trade";

async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export const fetchSuppliers = (farmId: string) => rows<Supplier>(supabase.from("supplier_balances").select("*").eq("farm_id", farmId).order("name"));
export const useSuppliers = (farmId: string | undefined) => useCached(farmId ? `suppliers.${farmId}` : null, () => fetchSuppliers(farmId!));

export type SupplierHistory = { moves: StockMove[]; payments: SupplierPayment[] };

/** A supplier's purchases, returns and payments, newest first; up to a day (all of them) for the account. */
export async function fetchSupplier(farmId: string, id: string, until?: string): Promise<SupplierHistory> {
  const limit = until ? 10_000 : 100;
  const last = until ?? "9999-12-31";
  const [moves, payments] = await Promise.all([
    rows<StockMove>(supabase.from("inventory_moves").select("*").eq("farm_id", farmId).eq("supplier_id", id).lte("move_date", last).order("move_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit)),
    rows<SupplierPayment>(supabase.from("supplier_payments").select("*").eq("farm_id", farmId).eq("supplier_id", id).lte("pay_date", last).order("pay_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit)),
  ]);
  return { moves, payments };
}

/** All purchases of one item, for prices by supplier and expiry dates. */
export const fetchPurchases = (itemId: string) =>
  rows<StockMove>(supabase.from("inventory_moves").select("*").eq("item_id", itemId).eq("move_type", "purchase").order("move_date", { ascending: false }).limit(20000));

export type EditableMove = StockMove & { updated_at?: string | null };

/** One stock entry to correct: from the server, else the copy (or waiting entry) on the phone. */
export async function loadMove(id: string, itemId: string): Promise<EditableMove | null> {
  if (isOnline()) {
    const r = await supabase.from("inventory_moves").select("*").eq("id", id).maybeSingle().then((x) => x, () => null);
    if (r?.data) return r.data as EditableMove;
  }
  return readView<EditableMove[]>(`moves.${itemId}`, pendingEntries())?.find((m) => m.id === id) ?? null;
}

/** Opens a receipt's photo with a link that works for an hour (the photos are private). */
export async function openReceipt(path: string) {
  const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 3600);
  if (error || !data) throw new Error(error?.message ?? "");
  await WebBrowser.openBrowserAsync(data.signedUrl);
}

export type FeedStock = { links: FeedLink[]; auto: boolean; approvedAt: string | null; items: FeedStockItem[]; uses: FeedUse[]; takenToday: boolean };

/** Which stock items the cattle eat, what today's feed takes, and whether it was taken already. */
export async function fetchFeedStock(farmId: string, day: string, totals: Parameters<typeof feedUse>[1]): Promise<FeedStock> {
  const [set, items, taken] = await Promise.all([
    supabase.from("cattle_feed_stock").select("links, auto, approved_at").eq("farm_id", farmId).maybeSingle(),
    rows<FeedStockItem>(supabase.from("inventory_stock").select("id, name, unit, unit_kg, on_hand").eq("farm_id", farmId).eq("archived", false).in("kind", ["feed", "supplement"]).order("name")),
    rows<{ id: string }>(supabase.from("inventory_moves").select("id").eq("farm_id", farmId).eq("move_date", day).not("source", "is", null).limit(1)),
  ]);
  if (set.error) throw new Error(set.error.message);
  const links = feedLinks(set.data?.links);
  return { links, auto: set.data?.auto === true, approvedAt: (set.data?.approved_at as string | null) ?? null, items, uses: feedUse(links, totals, items), takenToday: taken.length > 0 };
}

/** Takes today's feed off the stock (once a day: the database refuses a second time). */
export async function takeFeed(farmId: string, day: string, uses: FeedUse[]): Promise<"done" | "already" | "nothing"> {
  const before = await rows<{ id: string }>(supabase.from("inventory_moves").select("id").eq("farm_id", farmId).eq("move_date", day).not("source", "is", null).limit(1));
  if (before.length) return "already";
  const list = uses.filter((u) => u.take > 0).map((u) => ({ farm_id: farmId, item_id: u.item.id, move_date: day, move_type: "use", quantity: u.take, module: "dairy", source: "cattle_feed" }));
  if (!list.length) return "nothing";
  const { error } = await supabase.from("inventory_moves").insert(list);
  if (error?.code === "23505") return "already";
  if (error) throw new Error(error.message);
  return "done";
}

/** The owner's choice of items, and their permission to take the feed by itself (the database refuses anyone else). */
export async function saveFeedStock(farmId: string, links: FeedLink[], auto: boolean) {
  const { error } = await supabase.from("cattle_feed_stock").upsert({ farm_id: farmId, links, auto });
  if (error) throw new Error(error.message);
}
