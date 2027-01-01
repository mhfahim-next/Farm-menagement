"use server";

import { revalidatePath } from "next/cache";
import { MANAGERS, requireRole } from "@/lib/auth";
import { today } from "@/lib/format";
import { accountOf, dbError, wrongFarm, num, str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

const MODULES = ["dairy", "layer", "both"];
const STATUSES = ["present", "absent", "half_day", "leave"];
const PAY_TYPES = ["salary", "advance", "bonus"];

function refresh(id?: string) {
  revalidatePath("/dashboard/staff");
  if (id) revalidatePath(`/dashboard/staff/${id}`);
  revalidatePath("/dashboard/finance");
  revalidatePath("/dashboard", "layout");
}

export async function addStaff(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const name = str(formData, "name");
  if (!name) return { error: t("staff.giveName") };
  const worksOn = str(formData, "module") ?? "both";
  if (!MODULES.includes(worksOn)) return { error: t("staff.chooseModule") };
  const salary = num(formData, "monthly_salary") ?? 0;
  if (salary < 0) return { error: t("staff.badSalary") };

  const { error } = await supabase.from("staff").insert({
    farm_id: farm.id,
    name,
    phone: str(formData, "phone"),
    position: str(formData, "position"),
    module: worksOn,
    monthly_salary: salary,
    join_date: str(formData, "join_date") ?? undefined,
    notes: str(formData, "notes"),
  });
  if (error) return { error: dbError(t, error) };
  refresh();
  return { success: t("staff.added", { name }) };
}

export async function updateStaff(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  const name = str(formData, "name");
  if (!id || !name) return { error: t("staff.giveName") };
  const worksOn = str(formData, "module") ?? "both";
  if (!MODULES.includes(worksOn)) return { error: t("staff.chooseModule") };
  const salary = num(formData, "monthly_salary") ?? 0;
  if (salary < 0) return { error: t("staff.badSalary") };

  // Where the running account starts, and what stood before it.
  const start = str(formData, "ledger_start");
  if (start && !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return { error: t("staff.chooseMonth") };
  const openingAmount = num(formData, "opening_amount") ?? 0;
  if (openingAmount < 0) return { error: t("staff.enterAmount") };
  const kind = str(formData, "opening_kind");
  const opening = kind === "due" ? openingAmount : kind === "advance" ? -openingAmount : 0;

  // A leaving date means the worker no longer works here; unticking without one means today.
  let leftDate = str(formData, "left_date");
  if (leftDate && !/^\d{4}-\d{2}-\d{2}$/.test(leftDate)) leftDate = null;
  const active = formData.get("active") === "on" && !leftDate;
  if (!active && !leftDate) leftDate = today();

  const { error } = await supabase
    .from("staff")
    .update({
      name,
      phone: str(formData, "phone"),
      position: str(formData, "position"),
      module: worksOn,
      monthly_salary: salary,
      // The old salary was a mistake: the new one counts for every month.
      ...(formData.get("salary_all_months") === "on" ? { salary_history: null } : {}),
      active,
      left_date: leftDate,
      ...(formData.has("ledger_start") ? { ledger_start: start ? `${start}-01` : null, opening_balance: opening } : {}),
      notes: str(formData, "notes"),
    })
    .eq("id", id)
    .eq("farm_id", farm.id);
  if (error) return { error: dbError(t, error) };
  refresh(id);
  return { success: t("staff.updated") };
}

/** Attendance for every staff member on one date; saving the same day again overwrites it. */
export async function saveAttendance(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  if (wrongFarm(formData, farm.id)) return { error: t("offline.wrongFarm") };
  const date = str(formData, "att_date");
  if (!date) return { error: t("staff.chooseDate") };

  // Everyone is present unless marked otherwise, so only exceptions are stored:
  // "present" removes any earlier mark for that day.
  const rows: { farm_id: string; staff_id: string; att_date: string; status: string; note: string | null }[] = [];
  const presentIds: string[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("status_") || typeof value !== "string") continue;
    if (!STATUSES.includes(value)) continue;
    const staffId = key.slice("status_".length);
    if (value === "present") presentIds.push(staffId);
    else rows.push({ farm_id: farm.id, staff_id: staffId, att_date: date, status: value, note: str(formData, `note_${staffId}`) });
  }
  if (rows.length === 0 && presentIds.length === 0) return { error: t("staff.noStaffToMark") };

  if (presentIds.length) {
    const { error } = await supabase
      .from("staff_attendance")
      .delete()
      .eq("farm_id", farm.id)
      .eq("att_date", date)
      .in("staff_id", presentIds);
    if (error) return { error: dbError(t, error) };
  }
  if (rows.length) {
    const { error } = await supabase.from("staff_attendance").upsert(rows, { onConflict: "staff_id,att_date" });
    if (error) return { error: dbError(t, error) };
  }
  refresh();
  return { success: rows.length ? t("staff.absencesSaved", { n: rows.length }) : t("staff.allPresentSaved") };
}

/** The typed payment, ready to save, or what is wrong with it. */
function readPayment(formData: FormData, t: Awaited<ReturnType<typeof getI18n>>["t"]) {
  const month = str(formData, "pay_month"); // YYYY-MM
  const amount = num(formData, "amount");
  const payType = str(formData, "pay_type") ?? "salary";
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return { error: t("staff.chooseMonth") };
  if (amount == null || amount <= 0) return { error: t("staff.enterAmount") };
  if (!PAY_TYPES.includes(payType)) return { error: t("staff.choosePayType") };
  return { payment: { pay_month: `${month}-01`, pay_type: payType, amount, paid_on: str(formData, "paid_on") ?? undefined, note: str(formData, "note") } };
}

export async function addStaffPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const staffId = str(formData, "staff_id");
  if (!staffId) return { error: t("staff.chooseMonth") };
  const { payment, error: wrong } = readPayment(formData, t);
  if (!payment) return { error: wrong };

  const { error } = await supabase.from("staff_payments").insert({ farm_id: farm.id, staff_id: staffId, ...payment, ...accountOf(formData) });
  if (error) return { error: dbError(t, error) };
  refresh(staffId);
  return { success: t("staff.paymentAdded") };
}

/** Corrects money already given; it stays with the same worker. */
export async function updateStaffPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id) return { error: t("common.errorGeneric") };
  const { payment, error: wrong } = readPayment(formData, t);
  if (!payment) return { error: wrong };
  const { data, error } = await supabase
    .from("staff_payments")
    .update({ ...payment, account: "cash", ...accountOf(formData) })
    .eq("id", id)
    .eq("farm_id", farm.id)
    .select("staff_id")
    .maybeSingle();
  if (error) return { error: dbError(t, error) };
  if (!data) return { error: t("common.errorGeneric") };
  refresh(data.staff_id);
  return { success: t("staff.paymentAdded") };
}

export async function deleteStaffPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id) return { error: t("common.errorGeneric") };
  const { data, error } = await supabase
    .from("staff_payments")
    .delete()
    .eq("id", id)
    .eq("farm_id", farm.id)
    .select("staff_id")
    .maybeSingle();
  if (error) return { error: dbError(t, error) };
  refresh(data?.staff_id);
  return { success: t("staff.paymentDeleted") };
}

/**
 * Removes a worker added by mistake. Only while no payment is noted: paid salary
 * is part of the farm's expenses, so a worker who was paid is marked as left instead.
 */
export async function deleteStaff(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id) return { error: t("common.errorGeneric") };
  const { count, error: countError } = await supabase
    .from("staff_payments")
    .select("id", { count: "exact", head: true })
    .eq("staff_id", id)
    .eq("farm_id", farm.id);
  if (countError) return { error: dbError(t, countError) };
  if (count) return { error: t("staff.deleteHasPayments") };
  const { data, error } = await supabase.from("staff").delete().eq("id", id).eq("farm_id", farm.id).select("name").maybeSingle();
  if (error) return { error: dbError(t, error) };
  if (!data) return { error: t("common.errorGeneric") };
  refresh();
  return { success: t("staff.deleted", { name: data.name }) };
}
