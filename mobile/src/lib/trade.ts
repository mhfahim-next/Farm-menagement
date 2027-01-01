// Copied from the website (src/lib/trade.ts) so both give the same numbers; change both together.
// Stock (feed, medicine…) and sales to buyers. Pure helpers shared by pages and actions.
import type { Module } from "./modules";

export const ITEM_KINDS = ["feed", "medicine", "vaccine", "supplement", "other"] as const;
/** Picked in place of an item when it is not in the stock yet. */
export const NEW_ITEM = "new-item";
export const ITEM_UNITS = ["kg", "bag", "litre", "ml", "dose", "piece", "packet", "bottle"] as const;
export const MOVE_TYPES = ["purchase", "use", "adjust", "return"] as const;
export const PRODUCTS = ["milk", "eggs", "animal", "birds", "manure", "other"] as const;
export const SALE_UNITS = ["litre", "kg", "piece", "hali", "dozen", "tray", "head", "other"] as const;
export const PAY_METHODS = ["cash", "bkash", "nagad", "rocket", "bank", "other"] as const;

export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemUnit = (typeof ITEM_UNITS)[number];
export type MoveType = (typeof MOVE_TYPES)[number];
export type Product = (typeof PRODUCTS)[number];
export type SaleUnit = (typeof SALE_UNITS)[number];
export type PayMethod = (typeof PAY_METHODS)[number];
export type { Module };

export type StockItem = {
  id: string;
  farm_id: string;
  name: string;
  kind: ItemKind;
  unit: ItemUnit;
  unit_kg: number | null;
  module: Module;
  low_stock: number | null;
  notes: string | null;
  archived: boolean;
  on_hand: number;
  purchased: number;
  avg_cost: number | null;
  used_30d: number;
  /** Days that use covers, when the item came into use less than 30 days ago (see withUsedDays). */
  used_days?: number;
  last_purchase: string | null;
};

export type StockMove = {
  id: string;
  item_id: string;
  move_date: string;
  move_type: MoveType;
  quantity: number;
  unit_cost: number | null;
  total_cost: number | null;
  module: Module | null;
  flock_id: string | null;
  log_id: string | null;
  supplier: string | null;
  supplier_id?: string | null;
  /** Paid on the spot; null = paid in full. */
  paid_amount?: number | null;
  /** Paid from the cash box or the bank. */
  account?: "cash" | "bank";
  /** When the rest is to be paid, and when the goods expire (purchases, optional). */
  due_date?: string | null;
  expiry_date?: string | null;
  /** Lines bought together share this. */
  receipt_id?: string | null;
  /** Photo of the receipt, in the private "receipts" bucket. */
  photo_path?: string | null;
  /** Given to an animal: comes from (and is changed with) that health record. */
  health_id?: string | null;
  /** The cattle's daily feed: taken by a person, or by itself. */
  source?: "cattle_feed" | "cattle_feed_auto" | null;
  created_at?: string;
  notes: string | null;
};

export type Buyer = {
  id: string;
  name: string;
  phone: string | null;
  milk_rate: number | null;
  egg_rate: number | null;
  notes: string | null;
  archived: boolean;
  total_sales: number;
  total_paid: number;
  due: number;
  last_sale: string | null;
  last_payment: string | null;
};

export type Sale = {
  id: string;
  buyer_id: string | null;
  sale_date: string;
  product: Product;
  module: Module;
  quantity: number;
  unit: SaleUnit;
  unit_price: number | null;
  amount: number;
  paid_amount: number;
  fat_percent: number | null;
  snf_percent: number | null;
  cattle_id: string | null;
  flock_id: string | null;
  /** Birds in a bird sale (the quantity is their weight in kg). */
  head_count?: number | null;
  notes: string | null;
  /** Milk: which milking it came from; empty for the whole day. */
  session?: "morning" | "evening" | null;
};

export type Payment = { id: string; buyer_id: string; pay_date: string; amount: number; method: PayMethod; notes: string | null };

/** Usual unit and farm section for each product. */
export const PRODUCT_DEFAULTS: Record<Product, { unit: SaleUnit; module: Module }> = {
  milk: { unit: "litre", module: "dairy" },
  eggs: { unit: "piece", module: "layer" },
  animal: { unit: "head", module: "dairy" },
  birds: { unit: "kg", module: "broiler" },
  manure: { unit: "kg", module: "general" },
  other: { unit: "other", module: "general" },
};

/** Eggs in one unit (hali = 4 in Bangladesh, tray = 30). */
const EGGS_PER: Partial<Record<SaleUnit, number>> = { piece: 1, hali: 4, dozen: 12, tray: 30 };

/** Number of eggs in a sale, or null when the unit doesn't count eggs. */
export function eggCount(quantity: number, unit: SaleUnit) {
  const per = EGGS_PER[unit];
  return per ? quantity * per : null;
}

/** Days of stock left at the last 30 days' rate of use, or since it came into use (null when nothing was used). */
export function daysLeft(item: Pick<StockItem, "on_hand" | "used_30d" | "used_days">) {
  const perDay = Number(item.used_30d) / (item.used_days ?? 30);
  if (perDay <= 0) return null;
  return Math.max(0, Math.floor(Number(item.on_hand) / perDay));
}

export function isLow(item: Pick<StockItem, "on_hand" | "low_stock">) {
  return item.low_stock !== null && Number(item.on_hand) <= Number(item.low_stock);
}

/** A buyer's statement: sales and payments in date order with a running balance. */
export function statement(sales: Sale[], payments: Payment[]) {
  type Line =
    | { kind: "sale"; date: string; id: string; sale: Sale; delta: number; balance: number }
    | { kind: "payment"; date: string; id: string; payment: Payment; delta: number; balance: number };
  const lines: Omit<Line, "balance">[] = [
    ...sales.map((s) => ({ kind: "sale" as const, date: s.sale_date, id: s.id, sale: s, delta: Number(s.amount) - Number(s.paid_amount) })),
    ...payments.map((p) => ({ kind: "payment" as const, date: p.pay_date, id: p.id, payment: p, delta: -Number(p.amount) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === "sale" ? -1 : 1));
  let balance = 0;
  return lines.map((l) => {
    balance = Math.round((balance + l.delta) * 100) / 100;
    return { ...l, balance } as Line;
  });
}

/** Phone number for a WhatsApp link (Bangladesh numbers get the 880 country code). */
export function whatsappNumber(phone: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (/^01\d{9}$/.test(digits)) return `88${digits}`;
  if (/^8801\d{9}$/.test(digits)) return digits;
  return digits.length >= 8 ? digits : null;
}

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  /** Owed from before the app was used (negative = paid in advance). */
  opening_due: number;
  notes: string | null;
  archived: boolean;
  total_bought: number;
  total_paid: number;
  /** What the farm owes (negative = paid in advance). */
  due: number;
  last_purchase: string | null;
  last_payment: string | null;
};

export type SupplierPayment = { id: string; supplier_id: string; pay_date: string; amount: number; method: PayMethod; notes: string | null };

/** "Add a new one" in the supplier list of the purchase form. */
export const NEW_SUPPLIER = "new";

/** How a purchase was paid: all of it, part of it, or nothing yet. */
export const PAY_MODES = ["full", "part", "none"] as const;
export type PayMode = (typeof PAY_MODES)[number];

/** Paid on the spot for a purchase, or null when the amount typed doesn't fit the total. */
export function purchasePaid(mode: PayMode, total: number, typed: number | null): number | null {
  if (mode === "full") return total;
  if (mode === "none") return 0;
  if (typed === null || !Number.isFinite(typed) || typed < 0 || typed > total) return null;
  return Math.round(typed * 100) / 100;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What a purchase adds to the due; for goods returned, what comes off it (negative).
 * Without a paid amount it was paid (or paid back) in full.
 */
export function purchaseOwed(m: Pick<StockMove, "total_cost" | "paid_amount"> & { move_type?: MoveType }) {
  const total = Number(m.total_cost ?? 0);
  const owed = r2(total - (m.paid_amount == null ? total : Number(m.paid_amount)));
  return m.move_type === "return" && owed !== 0 ? -owed : owed;
}

/** Money paid for several items at once, filled in line by line. */
export function splitPaid(totals: number[], paid: number) {
  let left = r2(paid);
  return totals.map((x) => {
    const part = Math.min(x, left);
    left = r2(left - part);
    return r2(part);
  });
}

type Owing = Pick<StockMove, "id" | "move_date" | "total_cost" | "paid_amount"> & { created_at?: string };
/** Which purchases the due is still for: payments clear the oldest ones first, so what is left is for the newest. */
export function unpaidPurchases<M extends Owing>(due: number, purchases: M[]): { move: M; left: number }[] {
  let rest = r2(due);
  const out: { move: M; left: number }[] = [];
  for (const m of [...purchases].sort((a, b) => b.move_date.localeCompare(a.move_date) || (b.created_at ?? "").localeCompare(a.created_at ?? ""))) {
    if (rest <= 0) break;
    const left = Math.min(purchaseOwed(m), rest);
    if (left <= 0) continue;
    rest = r2(rest - left);
    out.push({ move: m, left: r2(left) });
  }
  return out;
}

/** What is left of each lot with an expiry date, taking it that the ones that expire first are used first. */
export function lotsLeft<L extends { expiry_date: string; quantity: number }>(onHand: number, lots: L[]): { lot: L; left: number }[] {
  let rest = onHand;
  const out: { lot: L; left: number }[] = [];
  for (const lot of [...lots].sort((a, b) => b.expiry_date.localeCompare(a.expiry_date))) {
    if (rest <= 0) break;
    const left = Math.min(Number(lot.quantity), rest);
    rest -= left;
    out.push({ lot, left: Math.round(left * 1000) / 1000 });
  }
  return out.reverse();
}

export type SupplierPrice = { key: string; supplierId: string | null; supplier: string | null; last: number; lastDate: string; average: number; times: number };
/** An item's price per unit from each supplier, cheapest last price first. */
export function priceBySupplier(moves: Pick<StockMove, "move_type" | "move_date" | "quantity" | "unit_cost" | "total_cost" | "supplier" | "supplier_id">[]): SupplierPrice[] {
  const by = new Map<string, { row: SupplierPrice; qty: number; cost: number }>();
  for (const m of [...moves].sort((a, b) => a.move_date.localeCompare(b.move_date))) {
    if (m.move_type !== "purchase" || m.total_cost === null || Number(m.total_cost) <= 0) continue;
    const key = m.supplier_id ?? m.supplier?.trim().toLowerCase() ?? "";
    const cur = by.get(key) ?? { row: { key, supplierId: m.supplier_id ?? null, supplier: m.supplier, last: 0, lastDate: "", average: 0, times: 0 }, qty: 0, cost: 0 };
    cur.qty += Number(m.quantity);
    cur.cost += Number(m.total_cost);
    cur.row = { ...cur.row, supplier: m.supplier, last: r2(m.unit_cost !== null ? Number(m.unit_cost) : Number(m.total_cost) / Number(m.quantity)), lastDate: m.move_date, average: r2(cur.cost / cur.qty), times: cur.row.times + 1 };
    by.set(key, cur);
  }
  return [...by.values()].map((x) => x.row).sort((a, b) => a.last - b.last);
}

/** A supplier's account: purchases and payments in date order, with what is owed after each, from the opening due. */
export function supplierStatement<M extends Pick<StockMove, "id" | "move_date" | "total_cost" | "paid_amount"> & { move_type?: MoveType }>(opening: number, purchases: M[], payments: SupplierPayment[]) {
  type Line =
    | { kind: "purchase"; date: string; id: string; move: M; balance: number }
    | { kind: "payment"; date: string; id: string; payment: SupplierPayment; balance: number };
  const lines = [
    ...purchases.map((m) => ({ kind: "purchase" as const, date: m.move_date, id: m.id, move: m, delta: purchaseOwed(m) })),
    ...payments.map((p) => ({ kind: "payment" as const, date: p.pay_date, id: p.id, payment: p, delta: -Number(p.amount) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === "purchase" ? -1 : 1));
  let balance = opening;
  return lines.map(({ delta, ...l }): Line => {
    balance = Math.round((balance + delta) * 100) / 100;
    return { ...l, balance };
  });
}

/** One month of a supplier's account: owed at the start, the month's entries, owed at the end. */
export function supplierMonth<L extends { date: string; balance: number }>(opening: number, lines: L[], from: string, to: string) {
  const before = lines.filter((l) => l.date < from);
  const start = before.length ? before[before.length - 1].balance : opening;
  const inMonth = lines.filter((l) => l.date >= from && l.date <= to);
  return { opening: start, lines: inMonth, closing: inMonth.length ? inMonth[inMonth.length - 1].balance : start };
}
