"use server";

import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import { parseCsv } from "@/lib/import-file";
import { isLeadStatus, leadsFromSheet } from "@/lib/leads";
import type { ActionState } from "@/lib/types";

const MAX_ROWS = 5000;
// Server Actions take at most 1 MB per request (Next.js default); a list of ~2,300 farms is ~600 KB.
const MAX_BYTES = 1_000_000;

export async function updateLead(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireSuperAdmin();
  const { t } = await getI18n();
  const id = Number(str(formData, "id"));
  const status = str(formData, "status");
  if (!Number.isSafeInteger(id) || id <= 0 || !isLeadStatus(status)) return { error: t("common.errorGeneric") };
  const { error } = await supabase.rpc("admin_update_lead", {
    p_id: id,
    p_status: status,
    p_notes: (str(formData, "notes") ?? "").slice(0, 2000),
    p_contacted: formData.get("contacted") === "on",
  });
  if (error) return { error: error.message };
  revalidatePath("/admin/leads");
  return { success: t("lead.saved") };
}

export async function importLeads(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireSuperAdmin();
  const { t } = await getI18n();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: t("lead.importNoFile") };
  if (file.size > MAX_BYTES) return { error: t("lead.importTooBig") };
  const { rows, skipped, missing } = leadsFromSheet(parseCsv(await file.text()));
  if (missing.length) return { error: t("lead.importNoName") };
  if (rows.length === 0) return { error: t("lead.importEmpty") };
  if (rows.length > MAX_ROWS) return { error: t("lead.importTooBig") };
  const { data, error } = await supabase.rpc("admin_import_leads", { p_rows: rows });
  if (error) return { error: error.message };
  const result = (data ?? {}) as { added?: number; skipped?: number };
  revalidatePath("/admin/leads");
  return { success: t("lead.importDone", { added: result.added ?? 0, skipped: (result.skipped ?? 0) + skipped }) };
}
