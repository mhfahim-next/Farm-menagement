"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { accountOf, dbError, wrongFarm, num, str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import { ITEM_KINDS, ITEM_UNITS, MOVE_TYPES, NEW_ITEM, NEW_SUPPLIER, PAY_METHODS, PAY_MODES, purchasePaid, splitPaid, type ItemKind, type ItemUnit, type MoveType, type PayMode } from "@/lib/trade";
import { isModule } from "@/lib/modules";
import { dropReceipt, ownReceipt } from "@/lib/receipts";
import type { ActionState } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;
type Db = Awaited<ReturnType<typeof requireRole>>["supabase"];

function itemFields(formData: FormData) {
  const kind = str(formData, "kind");
  const unit = str(formData, "unit");
  const section = str(formData, "module");
  return {
    name: str(formData, "name"),
    kind: (ITEM_KINDS as readonly string[]).includes(kind ?? "") ? (kind as ItemKind) : "feed",
    unit: (ITEM_UNITS as readonly string[]).includes(unit ?? "") ? (unit as ItemUnit) : "kg",
    unit_kg: num(formData, "unit_kg"),
    module: isModule(section) ? section : "general",
    low_stock: num(formData, "low_stock"),
    notes: str(formData, "notes"),
  };
}

function refresh() {
  revalidatePath("/dashboard", "layout");
}

export async function createItem(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const v = itemFields(formData);
  if (!v.name) return { error: t("stock.errName") };
  const { error } = await supabase.from("inventory_items").insert({ farm_id: farm.id, ...v });
  if (error) return { error: error.code === "23505" ? t("stock.errNameTaken") : dbError(t, error) };
  refresh();
  return { success: t("stock.itemSaved") };
}

export async function updateItem(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const v = itemFields(formData);
  if (!v.name) return { error: t("stock.errName") };
  const { error } = await supabase
    .from("inventory_items")
    .update({ ...v, archived: formData.get("archived") === "on" })
    .eq("id", id)
    .eq("farm_id", farm.id);
  if (error) return { error: error.code === "23505" ? t("stock.errNameTaken") : dbError(t, error) };
  refresh();
  return { success: t("stock.itemSaved") };
}

/** The supplier picked on a purchase, or a new one added from the same form (an existing one of that name is reused). */
async function findSupplier(supabase: Db, farmId: string, picked: string, newName: string | null, phone: string | null) {
  const columns = "id, name";
  if (picked !== NEW_SUPPLIER) {
    if (!UUID.test(picked)) return null;
    const { data } = await supabase.from("suppliers").select(columns).eq("id", picked).eq("farm_id", farmId).maybeSingle();
    return data as { id: string; name: string } | null;
  }
  if (!newName) return null;
  const { data, error } = await supabase.from("suppliers").insert({ farm_id: farmId, name: newName, phone }).select(columns).single();
  if (data) return data as { id: string; name: string };
  if (error?.code !== "23505") return null;
  const { data: all } = await supabase.from("suppliers").select(columns).eq("farm_id", farmId);
  const same = (v: string) => v.trim().toLowerCase();
  return ((all ?? []) as { id: string; name: string }[]).find((x) => same(x.name) === same(newName)) ?? null;
}

type NewItem = { name: string; unit: ItemUnit; kind: ItemKind; module: string };

/** Puts an item bought for the first time in the stock; one of that name is reused when it is counted in the same unit. */
async function addItem(supabase: Db, farmId: string, item: NewItem): Promise<{ id: string } | { error: string }> {
  const { t } = await getI18n();
  const { data, error } = await supabase.from("inventory_items").insert({ farm_id: farmId, ...item }).select("id").single();
  if (data) return { id: data.id as string };
  if (error?.code !== "23505") return { error: error ? dbError(t, error) : t("common.errorGeneric") };
  const { data: all } = await supabase.from("inventory_items").select("id, name, unit, archived").eq("farm_id", farmId);
  const same = (v: string) => v.trim().toLowerCase();
  const old = ((all ?? []) as { id: string; name: string; unit: string; archived: boolean }[]).find((x) => same(x.name) === same(item.name));
  return old && old.unit === item.unit && !old.archived ? { id: old.id } : { error: t("stock.errNameTaken") };
}

type PurchaseRow = Record<string, string | number | null>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the purchase form: one row per item, with the money paid shared out over them. */
async function readPurchase(supabase: Db, farmId: string, formData: FormData, addsItems = false): Promise<{ rows: PurchaseRow[] } | { error: string }> {
  const { t } = await getI18n();
  let raw: unknown;
  try {
    raw = JSON.parse(str(formData, "lines") ?? "");
  } catch {
    raw = null;
  }
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) return { error: t("common.errorGeneric") };
  const number = (v: unknown) => (v === "" || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
  const lines: { item: string; fresh: NewItem | null; qty: number; unit: number | null; total: number | null; expiry: string | null }[] = [];
  for (const l of raw as Record<string, unknown>[]) {
    const item = String(l?.item ?? "");
    const qty = number(l?.qty);
    const unit = number(l?.rate);
    let fresh: NewItem | null = null;
    if (addsItems && item === NEW_ITEM) {
      const name = String(l?.name ?? "").trim().slice(0, 80);
      if (!name) return { error: t("stock.errName") };
      const unit = ITEM_UNITS.find((x) => x === l?.unit) ?? "kg";
      const section = String(l?.module ?? "");
      fresh = { name, unit, kind: ITEM_KINDS.find((x) => x === l?.kind) ?? "feed", module: isModule(section) ? section : "general" };
    } else if (!UUID.test(item)) return { error: t("stock.errPickItem") };
    if (qty === null || qty <= 0) return { error: t("stock.errQty") };
    const total = unit !== null ? Math.round(qty * unit * 100) / 100 : number(l?.amount);
    if ((unit !== null && unit < 0) || (total !== null && total < 0)) return { error: t("finance.amountGreater") };
    const expiry = String(l?.expiry ?? "");
    lines.push({ item, fresh, qty, unit, total, expiry: DAY.test(expiry) ? expiry : null });
  }

  const asked = str(formData, "pay_mode");
  const mode = (PAY_MODES as readonly string[]).includes(asked ?? "") ? (asked as PayMode) : "full";
  const picked = str(formData, "supplier_id");
  if (!picked && mode !== "full") return { error: t("sup.errNeeded") };
  if (mode !== "full" && lines.some((l) => l.total === null)) return { error: t("finance.amountGreater") };
  const total = Math.round(lines.reduce((s, l) => s + (l.total ?? 0), 0) * 100) / 100;
  const paid = purchasePaid(mode, total, num(formData, "paid_amount"));
  if (paid === null) return { error: t("sup.errPaid") };
  const shares = splitPaid(lines.map((l) => l.total ?? 0), paid);
  let supplier: { id: string; name: string } | null = null;
  if (picked) {
    supplier = await findSupplier(supabase, farmId, picked, str(formData, "new_supplier"), str(formData, "new_supplier_phone"));
    if (!supplier) return { error: t(picked === NEW_SUPPLIER ? "sup.errName" : "sup.errPick") };
  }
  // Last, so that nothing is added when the rest of the form is not right yet.
  for (const l of lines) {
    if (!l.fresh) continue;
    const added = await addItem(supabase, farmId, l.fresh);
    if ("error" in added) return added;
    l.item = added.id;
  }
  const due = str(formData, "due_date");
  return {
    rows: lines.map((l, i) => ({
      item_id: l.item,
      move_date: str(formData, "move_date"),
      quantity: l.qty,
      unit_cost: l.unit,
      total_cost: l.total,
      supplier: supplier?.name ?? null,
      supplier_id: supplier?.id ?? null,
      paid_amount: supplier && l.total !== null ? shares[i] : null,
      due_date: due && DAY.test(due) && supplier && l.total !== null && shares[i] < l.total ? due : null,
      expiry_date: l.expiry,
      photo_path: ownReceipt(str(formData, "photo_path"), farmId),
      notes: str(formData, "notes"),
    })),
  };
}

/** One or more items bought together. */
export async function addPurchase(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const read = await readPurchase(supabase, farm.id, formData, true);
  if ("error" in read) return read;
  const receipt = read.rows.length > 1 ? crypto.randomUUID() : null;
  const { error } = await supabase.from("inventory_moves").insert(read.rows.map((row) => ({ ...row, farm_id: farm.id, move_type: "purchase", receipt_id: receipt, ...accountOf(formData) })));
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("stock.saved.purchase") };
}

/** Corrects one purchase that was already recorded. */
export async function updatePurchase(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const { data: old } = await supabase.from("inventory_moves").select("photo_path").eq("id", id).eq("farm_id", farm.id).eq("move_type", "purchase").maybeSingle();
  if (!old) return { error: t("common.errorGeneric") };
  const read = await readPurchase(supabase, farm.id, formData);
  if ("error" in read) return read;
  const { error } = await supabase.from("inventory_moves").update({ ...read.rows[0], ...(formData.has("account") ? { account: "cash", ...accountOf(formData) } : {}) }).eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  if (old.photo_path !== read.rows[0].photo_path) await dropReceipt(supabase, farm.id, old.photo_path);
  refresh();
  return { success: t("stock.moveUpdated") };
}

/** The value of goods going back, and whether the money came back or it comes off the due. */
async function readReturn(supabase: Db, farmId: string, formData: FormData) {
  const { t } = await getI18n();
  const total = num(formData, "amount");
  const credit = str(formData, "refund") === "credit";
  const picked = str(formData, "supplier_id");
  if (total !== null && total < 0) return { error: t("finance.amountGreater") };
  if (credit && !picked) return { error: t("sup.errPick") };
  if (credit && !total) return { error: t("stock.errReturnValue") };
  const supplier = picked ? await findSupplier(supabase, farmId, picked, null, null) : null;
  if (picked && !supplier) return { error: t("sup.errPick") };
  return { fields: { total_cost: total, unit_cost: null, supplier: supplier?.name ?? null, supplier_id: supplier?.id ?? null, paid_amount: supplier && total !== null ? (credit ? 0 : total) : null } };
}

/** Corrects a use or a return. Entries that come from a flock's log or a health record are changed there. */
export async function updateMove(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const { data: old } = await supabase.from("inventory_moves").select("move_type").eq("id", id).eq("farm_id", farm.id).is("log_id", null).is("health_id", null).in("move_type", ["use", "return"]).maybeSingle();
  if (!old) return { error: t("common.errorGeneric") };
  const quantity = num(formData, "quantity");
  if (quantity === null || quantity <= 0) return { error: t("stock.errQty") };
  let money = {};
  if (old.move_type === "return") {
    const read = await readReturn(supabase, farm.id, formData);
    if (read.error !== undefined) return { error: read.error };
    money = read.fields;
  }
  const { error } = await supabase.from("inventory_moves").update({ move_date: str(formData, "move_date"), quantity, notes: str(formData, "notes"), ...money }).eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: error.code === "23505" ? t("stock.errFeedTwice") : dbError(t, error) };
  refresh();
  return { success: t("stock.moveUpdated") };
}

export async function addMove(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t, f } = await getI18n();
  if (wrongFarm(formData, farm.id)) return { error: t("offline.wrongFarm") };
  const itemId = str(formData, "item_id");
  const type = str(formData, "move_type") as MoveType | null;
  if (!itemId || !UUID.test(itemId) || !type || !(MOVE_TYPES as readonly string[]).includes(type)) {
    return { error: t("stock.errPickItem") };
  }
  let quantity = num(formData, "quantity");
  if (type === "adjust") {
    // A stock count: the difference between what was counted and what the app shows.
    const counted = num(formData, "counted");
    const { data: item } = await supabase.from("inventory_stock").select("on_hand").eq("id", itemId).eq("farm_id", farm.id).maybeSingle();
    if (counted === null || counted < 0 || !item) return { error: t("stock.errCount") };
    quantity = Math.round((counted - Number(item.on_hand)) * 1000) / 1000;
    if (quantity === 0) return { success: t("stock.countMatches") };
  } else if (quantity === null || quantity <= 0) {
    return { error: t("stock.errQty") };
  }
  // Set by entries saved offline; a second copy of the same entry is ignored.
  const clientId = str(formData, "client_id");
  // More than there is can't leave the stock (an entry sent later is kept: it already happened).
  if ((type === "use" || type === "return") && !clientId) {
    const { data: item } = await supabase.from("inventory_stock").select("on_hand").eq("id", itemId).eq("farm_id", farm.id).maybeSingle();
    if (item && quantity > Number(item.on_hand)) return { error: t("stock.errNotEnough", { n: f.number(Math.max(0, Number(item.on_hand)), 3) }) };
  }

  let unitCost: number | null = null;
  let totalCost: number | null = null;
  if (type === "purchase") {
    unitCost = num(formData, "unit_price");
    totalCost = unitCost !== null ? Math.round(quantity * unitCost * 100) / 100 : num(formData, "amount");
    if (totalCost !== null && totalCost < 0) return { error: t("finance.amountGreater") };
  }
  let returned = {};
  if (type === "return") {
    const read = await readReturn(supabase, farm.id, formData);
    if (read.error !== undefined) return { error: read.error };
    returned = read.fields;
  }
  const flockId = str(formData, "flock_id");
  const usedBy = str(formData, "module");

  const { error } = await supabase.from("inventory_moves").insert({
    farm_id: farm.id,
    item_id: itemId,
    move_date: str(formData, "move_date"),
    move_type: type,
    quantity,
    unit_cost: unitCost,
    total_cost: totalCost,
    module: type === "use" && isModule(usedBy) ? usedBy : null,
    flock_id: type === "use" && flockId && UUID.test(flockId) ? flockId : null,
    supplier: type === "purchase" ? str(formData, "supplier") : null,
    ...returned,
    notes: str(formData, "notes"),
    client_id: clientId && UUID.test(clientId) ? clientId : null,
  });
  if (error && !(error.code === "23505" && clientId)) return { error: dbError(t, error) };
  refresh();
  return { success: t(`stock.saved.${type}`) };
}

/** A whole day's feed in one go: q_<item> holds how much of each. All of it is saved, or nothing. */
export async function addFeedDay(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t, f } = await getI18n();
  const day = str(formData, "move_date");
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: t("common.errorGeneric") };
  const given: { id: string; quantity: number }[] = [];
  for (const key of formData.keys()) {
    if (!key.startsWith("q_") || str(formData, key) === null) continue;
    const quantity = num(formData, key);
    if (quantity === 0) continue;
    if (quantity === null || quantity < 0 || !UUID.test(key.slice(2))) return { error: t("stock.errQty") };
    given.push({ id: key.slice(2), quantity: Math.round(quantity * 1000) / 1000 });
  }
  if (given.length === 0) return { error: t("feedDay.errNothing") };

  const { data, error: readError } = await supabase.from("inventory_stock").select("id, name, module, on_hand, unit").eq("farm_id", farm.id).in("id", given.map((g) => g.id));
  if (readError) return { error: dbError(t, readError) };
  const items = new Map((data ?? []).map((i) => [i.id as string, i]));
  const short: string[] = [];
  for (const g of given) {
    const item = items.get(g.id);
    if (!item) return { error: t("stock.errPickItem") };
    if (g.quantity > Number(item.on_hand)) short.push(`${item.name} (${f.number(Math.max(0, Number(item.on_hand)), 2)} ${t(`stock.unit.${item.unit as ItemUnit}`)})`);
  }
  if (short.length) return { error: t("feedDay.errShort", { list: short.join(", ") }) };

  const usedBy = str(formData, "module");
  const notes = str(formData, "notes");
  const { error } = await supabase.from("inventory_moves").insert(
    given.map((g) => ({ farm_id: farm.id, item_id: g.id, move_date: day, move_type: "use", quantity: g.quantity, module: isModule(usedBy) ? usedBy : (items.get(g.id)!.module as string), notes })),
  );
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("feedDay.saved", { n: f.number(given.length) }) };
}

export async function deleteMove(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  // Uses that come from a flock's daily log or an animal's health record are changed there, not here.
  const { data, error } = await supabase.from("inventory_moves").delete().eq("id", id).eq("farm_id", farm.id).is("log_id", null).is("health_id", null).select("photo_path");
  if (error) return { error: dbError(t, error) };
  await dropReceipt(supabase, farm.id, data?.[0]?.photo_path);
  refresh();
  return { success: t("stock.moveDeleted") };
}

// ---------------------------------------------------------------------
// Suppliers and payments to them
// ---------------------------------------------------------------------
function supplierFields(formData: FormData) {
  return {
    name: str(formData, "name"),
    phone: str(formData, "phone"),
    opening_due: num(formData, "opening_due") ?? 0,
    notes: str(formData, "notes"),
  };
}

export async function createSupplier(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const v = supplierFields(formData);
  if (!v.name) return { error: t("sup.errName") };
  const { data, error } = await supabase.from("suppliers").insert({ farm_id: farm.id, ...v }).select("id").single();
  if (error) return { error: error.code === "23505" ? t("sup.errTaken") : dbError(t, error) };
  refresh();
  redirect(`/dashboard/suppliers/${data.id}`);
}

export async function updateSupplier(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const v = supplierFields(formData);
  if (!v.name) return { error: t("sup.errName") };
  const { error } = await supabase
    .from("suppliers")
    .update({ ...v, archived: formData.get("archived") === "on" })
    .eq("id", id)
    .eq("farm_id", farm.id);
  if (error) return { error: error.code === "23505" ? t("sup.errTaken") : dbError(t, error) };
  refresh();
  return { success: t("sup.saved") };
}

export async function paySupplier(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const supplierId = str(formData, "supplier_id");
  const amount = num(formData, "amount");
  const method = str(formData, "method");
  if (!supplierId || !UUID.test(supplierId)) return { error: t("sup.errPick") };
  if (amount === null || amount <= 0) return { error: t("finance.amountGreater") };
  const { error } = await supabase.from("supplier_payments").insert({
    farm_id: farm.id,
    supplier_id: supplierId,
    pay_date: str(formData, "pay_date"),
    amount,
    method: (PAY_METHODS as readonly string[]).includes(method ?? "") ? method : "cash",
    notes: str(formData, "notes"),
  });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("sup.paymentSaved") };
}

export async function deleteSupplierPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const { error } = await supabase.from("supplier_payments").delete().eq("id", id).eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("sup.paymentDeleted") };
}
