import "server-only";
import type { SaleFormProps } from "@/components/sale-form";
import type { FarmContext } from "@/lib/auth";
import { today } from "@/lib/format";
import { milkLitres } from "@/lib/milk-stock";
import { loadMilkStock } from "@/lib/milk-stock-data";
import { keepsAnimals } from "@/lib/modules";
import type { Product, Sale } from "@/lib/trade";

/** What the sale form offers. With `sale` (being corrected) its own buyer, animal, batch, birds and milk are free to use again. */
export async function loadSaleForm(ctx: FarmContext, sale?: Sale): Promise<Omit<SaleFormProps, "action">> {
  const { supabase, farm } = ctx;
  const [{ data: buyers }, { data: cattle }, { data: flocks }, stock] = await Promise.all([
    supabase.from("buyer_balances").select("id, name, milk_rate, egg_rate, due, archived").eq("farm_id", farm.id).order("name"),
    keepsAnimals(farm) || sale?.cattle_id
      ? supabase.from("cattle").select("id, tag_number, name, status, deleted_at").eq("farm_id", farm.id).order("tag_number")
      : { data: [] },
    farm.has_layer || farm.has_broiler || sale?.flock_id
      ? supabase.from("flocks").select("id, name, kind, status, deleted_at").eq("farm_id", farm.id).order("placed_date", { ascending: false })
      : { data: [] },
    farm.has_dairy ? loadMilkStock(ctx) : null,
  ]);
  const herd = (cattle ?? []).filter((c) => c.id === sale?.cattle_id || (c.status === "active" && !c.deleted_at));
  const batches = (flocks ?? []).filter((x) => x.id === sale?.flock_id || (x.status === "active" && !x.deleted_at)) as { id: string; name: string; kind: string }[];
  const meat = farm.has_broiler || sale?.product === "birds" ? batches.filter((x) => x.kind !== "layer") : [];
  const { data: stats } = meat.length ? await supabase.from("flock_stats").select("flock_id, current_count").in("flock_id", meat.map((x) => x.id)) : { data: [] };
  const own = sale?.product === "birds" ? Number(sale.head_count ?? 0) : 0;
  const live = new Map((stats ?? []).map((x) => [x.flock_id as string, Number(x.current_count) + (x.flock_id === sale?.flock_id ? own : 0)]));
  const ownMilk = sale?.product === "milk" ? milkLitres(Number(sale.quantity), sale.unit) : 0;
  // Only what this farm produces.
  const products: Product[] = [
    ...(farm.has_dairy ? (["milk"] as const) : []),
    ...(farm.has_layer ? (["eggs"] as const) : []),
    ...(farm.has_broiler ? (["birds"] as const) : []),
    "animal",
    "manure",
    "other",
  ];

  return {
    buyers: (buyers ?? [])
      .filter((b) => !b.archived || b.id === sale?.buyer_id)
      .map((b) => ({
        id: b.id as string,
        name: b.name as string,
        milk_rate: b.milk_rate === null ? null : Number(b.milk_rate),
        egg_rate: b.egg_rate === null ? null : Number(b.egg_rate),
        due: Number(b.due) - (sale && b.id === sale.buyer_id ? Number(sale.amount) - Number(sale.paid_amount) : 0),
      })),
    cattle: herd.map((c) => ({ id: c.id as string, label: c.name ? `${c.tag_number} · ${c.name}` : (c.tag_number as string) })),
    flocks: batches.filter((x) => x.kind === "layer").map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    currency: farm.currency,
    today: today(),
    products: sale && !products.includes(sale.product) ? [sale.product, ...products] : products,
    meatFlocks: meat.map((x) => ({ id: x.id, name: x.name, live: live.get(x.id) ?? 0 })).filter((x) => x.live > 0),
    milk: stock && {
      start: stock.start,
      litres: stock.litres,
      days: stock.days.map(({ day, closing }) => ({ day, closing: sale && day >= sale.sale_date ? Math.round((closing + ownMilk) * 100) / 100 : closing })),
    },
  };
}
