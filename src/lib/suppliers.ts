// The suppliers page: who sells what, what is owed and what has to be paid soon.
import { purchaseOwed, unpaidPurchases, type ItemKind, type StockMove } from "./trade.ts";

/** What a supplier sells, seen from what was bought. */
export type SupplierGroup = "feed" | "medicine" | "other";
export const SUPPLIER_GROUPS: SupplierGroup[] = ["feed", "medicine", "other"];

export const groupOf = (kind: ItemKind): SupplierGroup =>
  kind === "feed" || kind === "supplement" ? "feed" : kind === "medicine" || kind === "vaccine" ? "medicine" : "other";

export type SupplierMove = Pick<StockMove, "id" | "supplier_id" | "move_type" | "move_date" | "total_cost" | "paid_amount" | "due_date"> & { created_at?: string; kind: ItemKind };
export type SupplierFacts = {
  groups: SupplierGroup[];
  /** Still owed with a day to pay by, up to the given day (late ones too). */
  soon: number;
  /** Bought since the start of the month, less what was sent back. */
  bought: number;
};

export function supplierFacts(due: number, moves: SupplierMove[], { until, monthStart }: { until: string; monthStart: string }): SupplierFacts {
  const purchases = moves.filter((m) => m.move_type === "purchase");
  const sold = new Set(purchases.map((m) => groupOf(m.kind)));
  const soon = unpaidPurchases(due, purchases.filter((m) => purchaseOwed(m) > 0)).reduce((s, u) => s + (u.move.due_date && u.move.due_date <= until ? u.left : 0), 0);
  const bought = moves.reduce((s, m) => (m.move_date < monthStart ? s : s + (m.move_type === "return" ? -1 : 1) * Number(m.total_cost ?? 0)), 0);
  return { groups: SUPPLIER_GROUPS.filter((g) => sold.has(g)), soon: Math.round(soon * 100) / 100, bought: Math.round(bought * 100) / 100 };
}
