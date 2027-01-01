"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MANAGERS, requireRole, STAFF, type FarmContext } from "@/lib/auth";
import { accountOf, dbError, num, str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import { isModule, moduleAllowed, type Module } from "@/lib/modules";
import { PAY_METHODS, PRODUCT_DEFAULTS, PRODUCTS, SALE_UNITS, type Product, type SaleUnit } from "@/lib/trade";
import type { ActionState } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;
const uuidOrNull = (v: string | null) => (v && UUID.test(v) ? v : null);

function refresh() {
  revalidatePath("/dashboard", "layout");
}

// ---------------------------------------------------------------------
// Buyers
// ---------------------------------------------------------------------
function buyerFields(formData: FormData) {
  return {
    name: str(formData, "name"),
    phone: str(formData, "phone"),
    milk_rate: num(formData, "milk_rate"),
    egg_rate: num(formData, "egg_rate"),
    notes: str(formData, "notes"),
  };
}

export async function createBuyer(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const v = buyerFields(formData);
  if (!v.name) return { error: t("sales.errBuyerName") };
  const { data, error } = await supabase.from("buyers").insert({ farm_id: farm.id, ...v }).select("id").single();
  if (error) return { error: error.code === "23505" ? t("sales.errBuyerTaken") : dbError(t, error) };
  refresh();
  // Coming from the sale form: go back to it with this buyer chosen.
  const back = str(formData, "back");
  if (back === "sale") redirect(`/dashboard/sales/new?buyer=${data.id}`);
  redirect(`/dashboard/buyers/${data.id}`);
}

export async function updateBuyer(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = uuidOrNull(str(formData, "id"));
  const v = buyerFields(formData);
  if (!id) return { error: t("common.errorGeneric") };
  if (!v.name) return { error: t("sales.errBuyerName") };
  const { error } = await supabase
    .from("buyers")
    .update({ ...v, archived: formData.get("archived") === "on" })
    .eq("id", id)
    .eq("farm_id", farm.id);
  if (error) return { error: error.code === "23505" ? t("sales.errBuyerTaken") : dbError(t, error) };
  refresh();
  return { success: t("sales.buyerSaved") };
}

// ---------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------
type SaleRow = Record<string, string | number | null>;

/** The typed sale, ready to save, or what is wrong with it. */
async function readSale({ supabase, farm }: Pick<FarmContext, "supabase" | "farm">, formData: FormData): Promise<{ row: SaleRow } | { error: string }> {
  const { t } = await getI18n();
  const product = str(formData, "product") as Product | null;
  if (!product || !(PRODUCTS as readonly string[]).includes(product)) return { error: t("sales.errProduct") };
  const unitRaw = str(formData, "unit");
  // Birds are always sold by weight.
  const unit: SaleUnit =
    product === "birds" ? "kg" : (SALE_UNITS as readonly string[]).includes(unitRaw ?? "") ? (unitRaw as SaleUnit) : PRODUCT_DEFAULTS[product].unit;

  const quantity = num(formData, "quantity");
  const unitPrice = num(formData, "unit_price");
  if (quantity === null || quantity <= 0) return { error: t("sales.errQty") };
  const amount = unitPrice !== null ? Math.round(quantity * unitPrice * 100) / 100 : num(formData, "amount");
  if (amount === null || amount <= 0) return { error: t("finance.amountGreater") };

  const buyerId = uuidOrNull(str(formData, "buyer_id"));
  // Without a buyer the sale is cash: paid in full.
  const paid = buyerId ? Math.min(num(formData, "paid_amount") ?? 0, amount) : amount;
  if (paid < 0) return { error: t("sales.errPaid") };

  const cattleId = product === "animal" ? uuidOrNull(str(formData, "cattle_id")) : null;
  const flockId = product === "eggs" || product === "animal" || product === "birds" ? uuidOrNull(str(formData, "flock_id")) : null;
  const headCount = product === "birds" ? num(formData, "head_count") : null;
  if (product === "birds") {
    if (!flockId) return { error: t("broiler.errBatch") };
    if (headCount === null || !Number.isInteger(headCount) || headCount <= 0) return { error: t("broiler.errHeads") };
  }
  // Which part of the farm earned it: milk → dairy, eggs → layer, birds → broiler,
  // an animal → its own section (goats, fattening or dairy).
  const moduleRaw = str(formData, "module");
  let section: Module;
  if (product === "milk") section = "dairy";
  else if (product === "birds") section = "broiler";
  else if (cattleId) {
    const { data: animal } = await supabase.from("cattle").select("species, is_fattening").eq("id", cattleId).eq("farm_id", farm.id).maybeSingle();
    section = animal?.species === "goat" || animal?.species === "sheep" ? "goat" : animal?.is_fattening ? "fattening" : "dairy";
  } else if (product === "eggs" || flockId) section = "layer";
  else if (moduleRaw && isModule(moduleRaw) && moduleAllowed(farm, moduleRaw)) section = moduleRaw;
  else section = PRODUCT_DEFAULTS[product].module;

  const session = str(formData, "session");
  if (product === "milk" && !session) return { error: t("sales.errSession") };
  return { row: {
    buyer_id: buyerId,
    sale_date: str(formData, "sale_date"),
    product,
    module: section,
    quantity,
    unit,
    unit_price: unitPrice,
    amount,
    paid_amount: paid,
    ...(product === "milk" && (session === "morning" || session === "evening") ? { session } : {}),
    fat_percent: product === "milk" ? num(formData, "fat_percent") : null,
    snf_percent: product === "milk" ? num(formData, "snf_percent") : null,
    cattle_id: cattleId,
    flock_id: flockId,
    head_count: headCount,
    notes: str(formData, "notes"),
  } };
}

async function saleError(error: { message: string; code?: string }): Promise<ActionState> {
  const { t } = await getI18n();
  const left = /BIRDS_LEFT:(\d+)/.exec(error.message);
  return { error: left ? t("broiler.errBirdsLeft", { n: Number(left[1]) }) : dbError(t, error) };
}

export async function addSale(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const read = await readSale(ctx, formData);
  if ("error" in read) return read;
  const { error } = await ctx.supabase.from("sales").insert({ farm_id: ctx.farm.id, ...read.row, ...accountOf(formData) });
  if (error) return saleError(error);
  refresh();
  return { success: t("sales.saleSaved") };
}

/** Corrects one sale. An animal no longer in it is back on the farm (the database sees to that). */
export async function updateSale(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = uuidOrNull(str(formData, "id"));
  if (!id) return { error: t("common.errorGeneric") };
  const read = await readSale(ctx, formData);
  if ("error" in read) return read;
  const { data, error } = await ctx.supabase
    .from("sales")
    .update({ session: null, ...read.row, ...(formData.has("account") ? { account: "cash", ...accountOf(formData) } : {}) })
    .eq("id", id)
    .eq("farm_id", ctx.farm.id)
    .select("id");
  if (error) return saleError(error);
  if (!data?.length) return { error: t("common.errorGeneric") };
  refresh();
  return { success: t("sales.saleSaved") };
}

export async function deleteSale(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = uuidOrNull(str(formData, "id"));
  if (!id) return { error: t("common.errorGeneric") };
  const { error } = await supabase.from("sales").delete().eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("sales.saleDeleted") };
}

// ---------------------------------------------------------------------
// Payments from buyers
// ---------------------------------------------------------------------
/** The typed payment, ready to save, or what is wrong with it. */
async function readBuyerPayment(formData: FormData) {
  const { t } = await getI18n();
  const buyerId = uuidOrNull(str(formData, "buyer_id"));
  const amount = num(formData, "amount");
  const method = str(formData, "method");
  if (!buyerId) return { error: t("sales.errBuyer") };
  if (amount === null || amount <= 0) return { error: t("finance.amountGreater") };
  return {
    row: {
      buyer_id: buyerId,
      pay_date: str(formData, "pay_date"),
      amount,
      method: (PAY_METHODS as readonly string[]).includes(method ?? "") ? method : "cash",
      notes: str(formData, "notes"),
    },
  };
}

export async function addPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const { row, error: wrong } = await readBuyerPayment(formData);
  if (!row) return { error: wrong };
  const { error } = await supabase.from("buyer_payments").insert({ farm_id: farm.id, ...row });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("sales.paymentSaved") };
}

export async function updatePayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = uuidOrNull(str(formData, "id"));
  if (!id) return { error: t("common.errorGeneric") };
  const { row, error: wrong } = await readBuyerPayment(formData);
  if (!row) return { error: wrong };
  const { data, error } = await supabase.from("buyer_payments").update(row).eq("id", id).eq("farm_id", farm.id).select("id");
  if (error) return { error: dbError(t, error) };
  if (!data?.length) return { error: t("common.errorGeneric") };
  refresh();
  return { success: t("sales.paymentSaved") };
}

export async function deletePayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = uuidOrNull(str(formData, "id"));
  if (!id) return { error: t("common.errorGeneric") };
  const { error } = await supabase.from("buyer_payments").delete().eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("sales.paymentDeleted") };
}
