"use server";

import { revalidatePath } from "next/cache";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { cashOn, cashStart } from "@/lib/cash";
import { today } from "@/lib/format";
import { accountOf, dbError, num, str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const refresh = () => revalidatePath("/dashboard/finance", "layout");

/** What was in hand on the first morning. Setting it again starts the count afresh from that day. */
export async function saveCashStart(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const amount = num(formData, "amount");
  const bank = num(formData, "bank_amount");
  const day = str(formData, "start_date");
  if (amount === null || bank === null) return { error: t("cash.errAmount") };
  if (!day || !DAY.test(day) || day > today()) return { error: t("cash.errDay") };
  const { error } = await supabase.from("cash_openings").upsert({ farm_id: farm.id, start_date: day, amount, bank_amount: bank }, { onConflict: "farm_id" });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("cash.startSaved") };
}

const KINDS = ["take", "put", "deposit", "withdraw"];

/** The owner puts money in or takes some out, or cash goes to or comes from the bank: not income, not an expense. */
export async function addCashMove(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const amount = num(formData, "amount");
  const day = str(formData, "entry_date");
  if (amount === null || amount <= 0) return { error: t("finance.amountGreater") };
  const kind = str(formData, "kind") ?? "";
  if (!KINDS.includes(kind)) return { error: t("common.errorGeneric") };
  const start = await cashStart(ctx);
  if (!start || !day || !DAY.test(day) || day > today() || day < start.start_date) return { error: t("cash.errDay") };
  const { error } = await ctx.supabase.from("cash_entries").insert({
    farm_id: ctx.farm.id,
    entry_date: day,
    kind,
    ...(kind === "put" || kind === "take" ? accountOf(formData) : {}),
    amount,
    notes: str(formData, "notes"),
  });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("cash.moveSaved") };
}

/** Money counted this evening: the difference from the books is written down, so they match again. */
export async function countCash(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t, f } = await getI18n();
  const counted = num(formData, "counted");
  if (counted === null || counted < 0) return { error: t("cash.errAmount") };
  const account = str(formData, "account") === "bank" ? "bank" : "cash";
  const book = await cashOn(ctx, today(1), account);
  if (book === null) return { error: t("cash.errDay") };
  const diff = Math.round((counted - book) * 100) / 100;
  if (diff === 0) return { success: t("cash.countOk") };
  const { error } = await ctx.supabase.from("cash_entries").insert({ farm_id: ctx.farm.id, entry_date: today(), kind: "count", account, amount: diff, notes: str(formData, "notes") });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t(diff > 0 ? "cash.countMore" : "cash.countLess", { amount: f.money(Math.abs(diff), ctx.farm.currency) }) };
}

export async function deleteCashEntry(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return { error: t("common.errorGeneric") };
  const { error } = await supabase.from("cash_entries").delete().eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("cash.deleted") };
}
