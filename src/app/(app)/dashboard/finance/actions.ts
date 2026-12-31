"use server";

import { revalidatePath } from "next/cache";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { dbError, num, str } from "@/lib/form";
import type { I18n } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;

/** The typed entry, ready to save, or what is wrong with it. */
function readEntry(formData: FormData, { t, rows }: Pick<I18n, "t" | "rows">) {
  const quantity = num(formData, "quantity");
  const unitPrice = num(formData, "unit_price");
  if ((quantity !== null && quantity <= 0) || (unitPrice !== null && unitPrice < 0)) return { error: t("finance.badQtyRate") };
  // With both a quantity and a rate, the stored total is always quantity × rate.
  const amount = quantity !== null && unitPrice !== null ? Math.round(quantity * unitPrice * 100) / 100 : num(formData, "amount");
  const category = str(formData, "category");
  const type = str(formData, "txn_type") === "income" ? "income" : "expense";
  if (!category) return { error: t("finance.chooseCategory") };
  if (!amount || amount <= 0) return { error: t("finance.amountGreater") };
  // "Milk sales" can't be an expense.
  const known = rows("finance_category").find((r) => r.value === category)?.meta.txn_type;
  if (known && known !== type) return { error: t("finance.chooseCategory") };
  return {
    entry: {
      txn_date: str(formData, "txn_date"),
      txn_type: type,
      module: str(formData, "module") ?? "general",
      category,
      amount,
      quantity,
      unit_price: unitPrice,
      description: str(formData, "description"),
      account: str(formData, "account") === "bank" ? "bank" : "cash",
    },
  };
}

export async function addTransaction(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const i18n = await getI18n();
  const { entry, error: wrong } = readEntry(formData, i18n);
  if (!entry) return { error: wrong };
  const { error } = await supabase.from("transactions").insert({ farm_id: farm.id, ...entry });
  if (error) return { error: dbError(i18n.t, error) };
  revalidatePath("/dashboard", "layout");
  return { success: i18n.t("finance.saved") };
}

export async function updateTransaction(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const i18n = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: i18n.t("common.errorGeneric") };
  const { entry, error: wrong } = readEntry(formData, i18n);
  if (!entry) return { error: wrong };
  const { data, error } = await supabase.from("transactions").update(entry).eq("id", id).eq("farm_id", farm.id).select("id");
  if (error) return { error: dbError(i18n.t, error) };
  if (!data?.length) return { error: i18n.t("common.errorGeneric") };
  revalidatePath("/dashboard", "layout");
  return { success: i18n.t("finance.saved") };
}

export async function deleteTransaction(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const { data, error } = await supabase.from("transactions").delete().eq("id", id).eq("farm_id", farm.id).select("id");
  if (error) return { error: dbError(t, error) };
  if (!data?.length) return { error: t("common.errorGeneric") };
  revalidatePath("/dashboard", "layout");
  return { success: t("finance.deleted") };
}
