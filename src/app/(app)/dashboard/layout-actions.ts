"use server";

import { revalidatePath } from "next/cache";
import { requireFarm } from "@/lib/auth";
import { dbError } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";
import { cleanLayout } from "@/lib/widgets";

/** Keeps this person's own overview; null goes back to the starting one. View-only members may arrange theirs too. */
export async function saveLayout(widgets: string[] | null): Promise<ActionState> {
  const { supabase, farm, user, role } = await requireFarm();
  const { t } = await getI18n();
  if (role === "vet" || (widgets !== null && !Array.isArray(widgets))) return { error: t("common.errorGeneric") };
  const { error } =
    widgets === null
      ? await supabase.from("dashboard_layouts").delete().eq("farm_id", farm.id).eq("user_id", user.id)
      : await supabase.from("dashboard_layouts").upsert({ farm_id: farm.id, user_id: user.id, widgets: cleanLayout(widgets, farm, role), updated_at: new Date().toISOString() }, { onConflict: "farm_id,user_id" });
  if (error) return { error: dbError(t, error) };
  revalidatePath("/dashboard");
  return { success: t("widget.saved") };
}
