import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { HealthStockItem } from "@/components/health-form";
import { STAFF } from "@/lib/auth";
import type { Role } from "@/lib/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

/** Medicine, vaccines and supplements a health record can take from the stock; nothing for vets, who have no access to it. */
export async function healthStock(db: Db, farmId: string, role: Role, keep?: string | null): Promise<HealthStockItem[] | undefined> {
  if (!STAFF.includes(role)) return undefined;
  const { data } = await db.from("inventory_stock").select("id, name, unit, on_hand, archived").eq("farm_id", farmId).in("kind", ["medicine", "vaccine", "supplement"]).order("name");
  return ((data ?? []) as (HealthStockItem & { archived: boolean })[]).filter((i) => !i.archived || i.id === keep).map((i) => ({ id: i.id, name: i.name, unit: i.unit, on_hand: Number(i.on_hand) }));
}
