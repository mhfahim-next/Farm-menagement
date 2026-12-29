// Farm activity log (Settings → Activity): rows written by database triggers
// (supabase/migrations/20261203000000_farm_activity.sql). Pure helpers so the
// links and details are easy to check.

export const ACTIVITY_ENTITIES = [
  "cattle",
  "milk_records",
  "health_records",
  "breeding_events",
  "cattle_weights",
  "transactions",
  "sales",
  "buyers",
  "buyer_payments",
  "inventory_items",
  "inventory_moves",
  "suppliers",
  "supplier_payments",
  "cash_openings",
  "cash_entries",
  "milk_stock_openings",
  "milk_stock_entries",
  "flocks",
  "flock_daily_logs",
  "flock_health_records",
  "staff",
  "staff_attendance",
  "staff_payments",
  "farm_members",
  "farm_invites",
] as const;
export type ActivityEntity = (typeof ACTIVITY_ENTITIES)[number];
export const isActivityEntity = (v: unknown): v is ActivityEntity =>
  typeof v === "string" && (ACTIVITY_ENTITIES as readonly string[]).includes(v);

export type ActivityAction = "insert" | "update" | "delete";
export type ActivityInfo = Record<string, string | number | boolean | null | undefined>;

export type ActivityRow = {
  id: number;
  user_id: string | null;
  entity: string;
  action: ActivityAction;
  record_id: string | null;
  row_count: number;
  info: ActivityInfo;
  changed: string[] | null;
  created_at: string;
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The animal a row is about, if any. */
export function activityCattleId(row: Pick<ActivityRow, "entity" | "record_id" | "info">): string | null {
  if (row.entity === "cattle") return row.record_id ?? null;
  return str(row.info.cattle_id);
}

/** Where to look at the record (null when it is gone or has no page). */
export function activityHref(row: Pick<ActivityRow, "entity" | "action" | "record_id" | "info">): string | null {
  const cattle = activityCattleId(row);
  if (row.entity === "cattle") return row.action !== "delete" && cattle ? `/dashboard/cattle/${cattle}` : null;
  if (cattle) return `/dashboard/cattle/${cattle}`;
  const flock = row.entity === "flocks" ? row.record_id : str(row.info.flock_id);
  if (flock && !(row.entity === "flocks" && row.action === "delete")) return `/dashboard/flocks/${flock}`;
  const staff = row.entity === "staff" ? row.record_id : str(row.info.staff_id);
  if (staff && !(row.entity === "staff" && row.action === "delete")) return `/dashboard/staff/${staff}`;
  const item = row.entity === "inventory_items" ? row.record_id : str(row.info.item_id);
  if (item && !(row.entity === "inventory_items" && row.action === "delete")) return `/dashboard/inventory/${item}`;
  if (row.entity === "suppliers") return row.action !== "delete" && row.record_id ? `/dashboard/inventory/suppliers/${row.record_id}` : null;
  if (row.entity === "farm_members" || row.entity === "farm_invites") return "/dashboard/settings";
  return null;
}

export type ActivityDetail =
  | { kind: "text"; value: string }
  | { kind: "enum"; value: string }
  | { kind: "litres"; value: number }
  | { kind: "money"; value: number }
  | { kind: "date"; value: string };

/**
 * A few words about the (first) row: what was given, how much, which day.
 * The animal's tag is shown separately (see activityCattleId).
 */
export function activityDetails(info: ActivityInfo): ActivityDetail[] {
  const out: ActivityDetail[] = [];
  const text = (k: string) => {
    const v = str(info[k]);
    if (v) out.push({ kind: "text", value: v });
    return v;
  };
  const en = (k: string) => {
    const v = str(info[k]);
    if (v) out.push({ kind: "enum", value: v });
  };
  if (!text("tag_number") && !text("name")) text("full_name");
  for (const k of ["record_type", "event_type", "result", "type", "session", "role"]) en(k);
  if (!text("product") && !text("description")) text("email");
  const litres = Number(info.quantity_liters);
  if (info.quantity_liters != null && Number.isFinite(litres)) out.push({ kind: "litres", value: litres });
  for (const k of ["amount", "total", "price"]) {
    const n = Number(info[k]);
    if (info[k] != null && Number.isFinite(n)) {
      out.push({ kind: "money", value: n });
      break;
    }
  }
  for (const k of ["record_date", "event_date", "sale_date", "payment_date", "log_date", "date"]) {
    const v = str(info[k]);
    if (v && /^\d{4}-\d{2}-\d{2}/.test(v)) {
      out.push({ kind: "date", value: v.slice(0, 10) });
      break;
    }
  }
  return out;
}

/** Changed columns worth naming (ids and bookkeeping columns left out). */
export function activityChangedFields(changed: string[] | null | undefined): string[] {
  return (changed ?? []).filter((k) => !/(^id$|_id$|^deleted_at$|^created_by$|^updated_by$)/.test(k));
}

/** "2026-12-03T05:10:00Z" → the Bangladesh calendar day "2026-12-03", for grouping. */
export function activityDay(createdAt: string): string {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return createdAt.slice(0, 10);
  return new Date(at.getTime() + 6 * 3600_000).toISOString().slice(0, 10);
}

/** "2026-12-03T05:10:00Z" → "11:10", the Bangladesh time of day. */
export function activityTime(createdAt: string): string {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return "";
  return new Date(at.getTime() + 6 * 3600_000).toISOString().slice(11, 16);
}
