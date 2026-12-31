"use server";

import { revalidatePath } from "next/cache";
import { requireRole, STAFF } from "@/lib/auth";
import { MILK_MAX_FAT, MILK_MAX_HERD, MILK_MAX_LITRES } from "@/lib/cattle";
import { dbError, wrongFarm, str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

/** Saves one milking session for many cows at once (re-saving overwrites). */
export async function saveMilkSession(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t, f } = await getI18n();
  if (wrongFarm(formData, farm.id)) return { error: t("offline.wrongFarm") };
  const recordDate = str(formData, "record_date");
  const session = str(formData, "session");
  if (!recordDate || !session) return { error: t("milk.chooseDateSession") };

  const rows: {
    farm_id: string;
    cattle_id: string;
    record_date: string;
    session: string;
    quantity_liters: number;
    fat_percent: number | null;
  }[] = [];

  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("qty_") || typeof value !== "string" || value.trim() === "") continue;
    const cattleId = key.slice(4);
    const qty = Number(value);
    if (!Number.isFinite(qty) || qty < 0) return { error: t("milk.litresPositive") };
    if (qty > MILK_MAX_LITRES) return { error: t("milk.litresMax", { n: MILK_MAX_LITRES }) };
    const fatRaw = formData.get(`fat_${cattleId}`);
    const fat = typeof fatRaw === "string" && fatRaw.trim() !== "" ? Number(fatRaw) : null;
    if (fat !== null && (!Number.isFinite(fat) || fat < 0 || fat > MILK_MAX_FAT)) return { error: t("milk.fatRange", { n: MILK_MAX_FAT }) };
    rows.push({
      farm_id: farm.id,
      cattle_id: cattleId,
      record_date: recordDate,
      session,
      quantity_liters: qty,
      fat_percent: fat !== null && Number.isFinite(fat) ? fat : null,
    });
  }

  if (rows.length === 0) return { error: t("milk.enterOne") };

  const { error } = await supabase
    .from("milk_records")
    .upsert(rows, { onConflict: "cattle_id,record_date,session" });
  if (error) return { error: dbError(t, error) };

  revalidatePath("/dashboard", "layout");
  const total = rows.reduce((s, r) => s + r.quantity_liters, 0);
  return { success: t("milk.saved", { n: rows.length, l: f.number(total, 1) }) };
}

/** Saves the whole herd's morning and evening milk of a day, one number each. An empty field is a milking not written down. */
export async function saveHerdMilk(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t, f } = await getI18n();
  if (wrongFarm(formData, farm.id)) return { error: t("offline.wrongFarm") };
  const day = str(formData, "record_date");
  if (!day) return { error: t("milk.chooseDateSession") };
  const [morning, evening] = ["morning", "evening"].map((k) => {
    const v = str(formData, k);
    return v ? Number(v) : null;
  });
  const typed = [morning, evening].filter((n) => n !== null);
  if (typed.length === 0) return { error: t("milk.enterHerd") };
  if (typed.some((n) => !Number.isFinite(n) || n < 0)) return { error: t("milk.litresPositive") };
  if (typed.some((n) => n > MILK_MAX_HERD)) return { error: t("milk.herdMax", { n: f.number(MILK_MAX_HERD) }) };

  const { error } = await supabase.rpc("save_herd_milk", { p_farm: farm.id, p_day: day, p_morning: morning, p_evening: evening });
  if (error) return { error: dbError(t, error) };

  revalidatePath("/dashboard", "layout");
  return { success: t("milk.herdSaved", { l: t("common.litersShort", { n: f.number(typed.reduce((s, n) => s + n, 0), 2) }) }) };
}
