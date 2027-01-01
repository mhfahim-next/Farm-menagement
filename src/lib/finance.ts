// Helpers for the unified money ledger (the finance_ledger view).
import { breedsAnimals, keepsAnimals, keepsPoultry, type FarmKinds, type Module } from "./modules.ts";

export type LedgerSource = "manual" | "health" | "breeding" | "flock_health" | "salary" | "inventory" | "sale";
export type LedgerView = "all" | Module;

export type LedgerRow = {
  farm_id: string;
  txn_date: string;
  txn_type: "income" | "expense";
  module: Module;
  category: string;
  amount: number;
  description: string | null;
  source: LedgerSource;
  source_id: string;
  ref_id: string | null;
  quantity: number | null;
  unit_price: number | null;
};

/** Where a row came from, so the user can open and fix it there. */
export function ledgerHref(row: Pick<LedgerRow, "source" | "source_id" | "ref_id">): string | null {
  switch (row.source) {
    case "health":
      return `/dashboard/health/${row.source_id}/edit`;
    case "breeding":
      return `/dashboard/breeding/${row.source_id}/edit`;
    case "flock_health":
      return `/dashboard/flock-health/${row.source_id}/edit`;
    case "salary":
      return row.ref_id ? `/dashboard/staff/${row.ref_id}` : null;
    case "inventory":
      return row.ref_id ? `/dashboard/inventory/${row.ref_id}` : null;
    case "sale":
      return row.ref_id ? `/dashboard/buyers/${row.ref_id}` : "/dashboard/sales";
    case "manual":
      return `/dashboard/finance/${row.source_id}/edit`;
    default:
      return null;
  }
}

/** Where every expense is written, and where correcting one from its list comes back to. */
export const EXPENSES = "/dashboard/expenses";
export const fromExpenses = (params: { from?: string | string[] }) => params.from === "expenses";

/** The page that corrects exactly this expense. */
export function expenseEditHref(row: Pick<LedgerRow, "source" | "source_id" | "ref_id">): string | null {
  const page =
    row.source === "inventory" ? `/dashboard/inventory/edit/${row.source_id}`
    : row.source === "salary" ? `/dashboard/staff/payment/${row.source_id}`
    : row.source === "sale" ? null
    : ledgerHref(row);
  return page && `${page}?from=expenses`;
}

export function ledgerTotals(rows: Pick<LedgerRow, "txn_type" | "category" | "amount">[]) {
  let income = 0;
  let expense = 0;
  const cats = new Map<string, { txn_type: "income" | "expense"; category: string; total: number }>();
  for (const r of rows) {
    const amount = Number(r.amount);
    if (r.txn_type === "income") income += amount;
    else expense += amount;
    const key = `${r.txn_type}|${r.category}`;
    const cur = cats.get(key) ?? { txn_type: r.txn_type, category: r.category, total: 0 };
    cur.total += amount;
    cats.set(key, cur);
  }
  const byCategory = [...cats.values()].sort(
    (a, b) => (a.txn_type === b.txn_type ? 0 : a.txn_type === "income" ? -1 : 1) || b.total - a.total,
  );
  return { income, expense, byCategory };
}

const cents = (n: number) => Math.round(n * 100) / 100;

type FlowDay = Record<"cash_open" | "cash_in" | "cash_out" | "cash_close" | "bank_open" | "bank_in" | "bank_out" | "bank_close", number>;

/**
 * Cash and bank as one pile of money. Cash put in the bank (or taken out of it) leaves one
 * and enters the other, so it is neither money that came in nor money that went out.
 */
export function moneyFlow(days: FlowDay[], movedBetween: number) {
  if (days.length === 0) return null;
  const sum = (a: "cash_in" | "cash_out" | "bank_in" | "bank_out") => days.reduce((n, d) => n + d[a], 0);
  const last = days[days.length - 1];
  return {
    open: cents(days[0].cash_open + days[0].bank_open),
    came: cents(sum("cash_in") + sum("bank_in") - movedBetween),
    went: cents(sum("cash_out") + sum("bank_out") - movedBetween),
    close: cents(last.cash_close + last.bank_close),
  };
}

/** The part of sales (or purchases) that was not paid on the spot. */
export const onCredit = (rows: { total: number | null; paid: number | null }[]) =>
  cents(rows.reduce((s, r) => s + Math.max(0, Number(r.total ?? 0) - Number(r.paid ?? r.total ?? 0)), 0));

/** The picture of a category; a farm's own ones share a note. */
export const categoryIcon = (category: string) => ICONS[category] ?? "📝";

const ICONS: Record<string, string> = {
  Feed: "🌾",
  "Medicine & vet": "💊",
  "Breeding & AI": "🧬",
  Labour: "👷",
  "Electricity & water": "⚡",
  "Animal purchase": "🐄",
  "Chicks / pullets": "🐥",
  Equipment: "🔧",
  Transport: "🚚",
  Rent: "🏠",
  "Milk sales": "🥛",
  "Egg sales": "🥚",
  "Animal sales": "🐄",
  "Manure sales": "🌱",
};

export type EntryType = "income" | "expense";
export type EntryChoice = { value: string; label: string; icon: string };
/** A category with a page of its own, where writing it also keeps the stock, wages or records right. */
export type EntryGuide = EntryChoice & { href: string };
export type EntryChoices = { direct: EntryChoice[]; guided: EntryGuide[] };

/** Costs that are more than an amount: they also go to the stock, an animal's records or a worker's account. */
export type ExpenseForm = "feed" | "medicine" | "breeding" | "labour";

/** Which form an expense category opens; null = just the amount. Wages are only for managers. */
export function expenseForm(category: string, manager: boolean): ExpenseForm | null {
  switch (category) {
    case "Feed":
      return "feed";
    case "Medicine & vet":
      return "medicine";
    case "Breeding & AI":
      return "breeding";
    case "Labour":
      return manager ? "labour" : null;
    default:
      return null;
  }
}

/** The page an income category is better written on. */
export function guideHref(category: string): string | null {
  switch (category) {
    case "Milk sales":
      return "/dashboard/sales/new?product=milk";
    case "Egg sales":
      return "/dashboard/sales/new?product=eggs";
    case "Animal sales":
      return "/dashboard/sales/new?product=animal";
    default:
      return null;
  }
}

const fitsFarm = (category: string, farm: FarmKinds) =>
  category === "Breeding & AI" ? breedsAnimals(farm)
  : category === "Milk sales" ? farm.has_dairy
  : category === "Egg sales" ? farm.has_layer
  : category === "Chicks / pullets" ? keepsPoultry(farm)
  : category === "Animal purchase" ? keepsAnimals(farm)
  : true;

/** The categories of one type for the entry form. `keep` is the record's own category while editing. */
export function entryChoices(
  options: { value: string; label: string; meta: { txn_type?: EntryType } }[],
  type: EntryType,
  farm: FarmKinds,
  keep?: string,
): EntryChoices {
  const out: EntryChoices = { direct: [], guided: [] };
  for (const o of options) {
    if ((o.meta.txn_type ?? "expense") !== type || (o.value !== keep && !fitsFarm(o.value, farm))) continue;
    const choice = { value: o.value, label: o.label, icon: categoryIcon(o.value) };
    const href = guideHref(o.value);
    if (href && o.value !== keep) out.guided.push({ ...choice, href });
    else out.direct.push(choice);
  }
  return out;
}

/** The first tab of the profit page, named after what this farm produces. */
export const profitTabKey = (farm: FarmKinds) =>
  farm.has_dairy && farm.has_layer ? "profit.titleBoth" as const : farm.has_dairy ? "profit.titleMilk" as const : farm.has_layer ? "profit.titleEggs" as const : "profit.title" as const;
