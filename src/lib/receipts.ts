import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Private bucket with the photos of purchase receipts, one folder per farm. */
export const RECEIPT_BUCKET = "receipts";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

/** Links to receipt photos that work for an hour, by path. */
export async function receiptUrls(db: Db, paths: (string | null | undefined)[]) {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  if (list.length === 0) return new Map<string, string>();
  const { data } = await db.storage.from(RECEIPT_BUCKET).createSignedUrls(list, 3600);
  const urls = new Map<string, string>();
  for (const d of data ?? []) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  return urls;
}

/** A path the browser uploaded for this farm, or null for anything else. */
export const ownReceipt = (path: string | null, farmId: string) => (path && new RegExp(`^${farmId}/[0-9a-f-]{36}\\.jpg$`).test(path) ? path : null);

/** Deletes a photo that no purchase uses any more (lines bought together share one). */
export async function dropReceipt(db: Db, farmId: string, path: string | null | undefined) {
  if (!path) return;
  const { count, error } = await db.from("inventory_moves").select("id", { count: "exact", head: true }).eq("farm_id", farmId).eq("photo_path", path);
  if (!error && count === 0) await db.storage.from(RECEIPT_BUCKET).remove([path]);
}
