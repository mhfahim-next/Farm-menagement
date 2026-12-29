"use server";

import { revalidatePath } from "next/cache";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { dbError, num, str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import { loadMilkStock } from "@/lib/milk-stock-data";
import type { ActionState } from "@/lib/types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const refresh = () => revalidatePath("/dashboard", "layout");

/** Litres in the fridge on the first morning. Setting it again counts afresh from that day. */
export async function saveMilkStart(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const litres = num(formData, "litres");
  const day = str(formData, "start_date");
  if (litres === null || litres < 0) return { error: t("mstock.errLitres") };
  if (!day || !DAY.test(day) || day > today()) return { error: t("cash.errDay") };
  const { error } = await supabase.from("milk_stock_openings").upsert({ farm_id: farm.id, start_date: day, litres }, { onConflict: "farm_id" });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("mstock.started") };
}

/** Milk that left without being sold: home, calves, thrown away. */
export async function addMilkUse(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const litres = num(formData, "litres");
  const day = str(formData, "entry_date");
  const kind = str(formData, "kind");
  if (litres === null || litres <= 0) return { error: t("mstock.errLitres") };
  const stock = await loadMilkStock(ctx);
  if (!stock || !day || !DAY.test(day) || day > today() || day < stock.start) return { error: t("cash.errDay") };
  const { error } = await ctx.supabase.from("milk_stock_entries").insert({
    farm_id: ctx.farm.id,
    entry_date: day,
    kind: kind === "calf" || kind === "waste" ? kind : "home",
    litres,
    notes: str(formData, "notes"),
  });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("cash.moveSaved") };
}

/** Milk measured now: the difference from the books is written down, so they match again. */
export async function measureMilk(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t, f } = await getI18n();
  const measured = num(formData, "measured");
  if (measured === null || measured < 0) return { error: t("mstock.errLitres") };
  const stock = await loadMilkStock(ctx);
  if (!stock) return { error: t("common.errorGeneric") };
  const diff = Math.round((measured - stock.now) * 100) / 100;
  if (diff === 0) return { success: t("cash.countOk") };
  const { error } = await ctx.supabase.from("milk_stock_entries").insert({ farm_id: ctx.farm.id, entry_date: today(), kind: "count", litres: diff });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t(diff > 0 ? "mstock.more" : "mstock.less", { n: f.number(Math.abs(diff), 2) }) };
}

export async function deleteMilkEntry(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return { error: t("common.errorGeneric") };
  const { error } = await supabase.from("milk_stock_entries").delete().eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("cash.deleted") };
}
