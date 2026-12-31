// The sales and income/expense pages, one day or one month at a time. Pure helpers.
import type { MonthSummary } from "./profit.ts";
import { addMonths, monthBounds } from "./bill.ts";
import { milkLitres } from "./milk-stock.ts";

export type Period = { mode: "day" | "month"; value: string; from: string; to: string; prev: string; next: string | null };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const isDay = (v: string) => /^20\d{2}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && iso(new Date(v)) === v;
const shift = (day: string, n: number) => iso(new Date(Date.parse(day) + n * 86_400_000));

/** ?day=YYYY-MM-DD or ?month=YYYY-MM; anything else is today. `next` is null when it would be in the future. */
export function periodOf(sp: { day?: unknown; month?: unknown }, today: string): Period {
  const month = typeof sp.month === "string" ? monthBounds(sp.month) : null;
  if (month && !(typeof sp.day === "string" && isDay(sp.day))) {
    const value = sp.month as string;
    const next = addMonths(value, 1);
    return { mode: "month", value, ...month, prev: addMonths(value, -1), next: next <= today.slice(0, 7) ? next : null };
  }
  const value = typeof sp.day === "string" && isDay(sp.day) ? sp.day : today;
  const next = shift(value, 1);
  return { mode: "day", value, from: value, to: value, prev: shift(value, -1), next: next <= today ? next : null };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

type SaleLike = { sale_date: string; product: string; unit: string; quantity: number; amount: number; paid_amount: number };
type PaymentLike = { pay_date: string; amount: number };
export type SalesTotals = { sold: number; received: number; owed: number; litres: number; eggs: number };

const EGGS: Record<string, number> = { piece: 1, hali: 4, dozen: 12, tray: 30 };

/** Sold, money that came in (paid with a sale, or for older dues), and what went on credit. */
export function salesTotals(sales: SaleLike[], payments: PaymentLike[]): SalesTotals {
  const s = { sold: 0, received: 0, owed: 0, litres: 0, eggs: 0 };
  for (const x of sales) {
    const amount = Number(x.amount);
    const paid = Number(x.paid_amount);
    s.sold += amount;
    s.received += paid;
    s.owed += Math.max(0, amount - paid);
    if (x.product === "milk") s.litres += milkLitres(Number(x.quantity), x.unit);
    if (x.product === "eggs") s.eggs += Number(x.quantity) * (EGGS[x.unit] ?? 0);
  }
  for (const p of payments) s.received += Number(p.amount);
  return { sold: r2(s.sold), received: r2(s.received), owed: r2(s.owed), litres: r2(s.litres), eggs: s.eggs };
}

/** One line per day that has a sale or a payment, newest first. */
export function salesByDay(sales: SaleLike[], payments: PaymentLike[]) {
  const days = [...new Set([...sales.map((s) => s.sale_date), ...payments.map((p) => p.pay_date)])].sort().reverse();
  return days.map((day) => ({ day, ...salesTotals(sales.filter((s) => s.sale_date === day), payments.filter((p) => p.pay_date === day)) }));
}

/** One line per day with income or expense, newest first. */
export function moneyByDay(rows: { txn_date: string; txn_type: "income" | "expense"; amount: number }[]) {
  const days = new Map<string, { day: string; income: number; expense: number }>();
  for (const r of rows) {
    const d = days.get(r.txn_date) ?? { day: r.txn_date, income: 0, expense: 0 };
    d[r.txn_type] = r2(d[r.txn_type] + Number(r.amount));
    days.set(r.txn_date, d);
  }
  return [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
}

/** Days a day's cost is averaged over. */
export const COST_DAYS = 30;

/** First day of the 30 that end on `day`. */
export const costFrom = (day: string) => shift(day, 1 - COST_DAYS);

const SPENDING = ["dairy_expense", "layer_expense", "general_expense", "other_expense", "dairy_feed_expense", "layer_feed_expense"] as const;

/**
 * One day for the cost and profit page. Feed and wages are paid in one go for many
 * days, so the day carries a 30th of the last 30 days' spending, not what was paid that day.
 * `day` is the summary of the day itself, `last30` the summaries (one per month) of the 30 days.
 */
export function daySummary(day: MonthSummary, last30: MonthSummary[]): MonthSummary {
  const out = { ...day };
  for (const k of SPENDING) out[k] = last30.reduce((s, m) => s + Number(m[k] ?? 0), 0) / COST_DAYS;
  return out;
}

export type MilkRow = { record_date: string; cattle_id: string | null; session: string; quantity_liters: number; fat_percent: number | null; notes: string | null };
export type MilkDay = { day: string; /** Null: the rest of the herd, written as one number. */ cow: string | null; morning: number | null; evening: number | null; other: number | null; total: number; fat: number | null; notes: string };

/** One line per cow per day: morning and evening side by side. Fat is the average, weighed by litres. */
export function milkByCow(rows: MilkRow[]): MilkDay[] {
  const out = new Map<string, MilkDay & { fatSum: number; fatLitres: number }>();
  for (const r of rows) {
    if (r.cattle_id === null && Number(r.quantity_liters) === 0) continue; // every litre is on a cow's own line
    const key = `${r.record_date}|${r.cattle_id}`;
    const d = out.get(key) ?? { day: r.record_date, cow: r.cattle_id, morning: null, evening: null, other: null, total: 0, fat: null, notes: "", fatSum: 0, fatLitres: 0 };
    const litres = Number(r.quantity_liters);
    const when = r.session === "morning" || r.session === "evening" ? r.session : "other";
    d[when] = r2((d[when] ?? 0) + litres);
    d.total = r2(d.total + litres);
    if (r.fat_percent !== null && r.fat_percent !== undefined && litres > 0) {
      d.fatSum += Number(r.fat_percent) * litres;
      d.fatLitres += litres;
      d.fat = r2(d.fatSum / d.fatLitres);
    }
    if (r.notes) d.notes = d.notes ? `${d.notes}; ${r.notes}` : r.notes;
    out.set(key, d);
  }
  return [...out.values()].map(({ day, cow, morning, evening, other, total, fat, notes }) => ({ day, cow, morning, evening, other, total, fat, notes }));
}

/** Runs of lines with the same date, so paper can show the date once. A long day is cut into parts that fit on a page. */
export function sameDate<T>(rows: T[], dateOf: (row: T) => unknown, most = 15): T[][] {
  const out: T[][] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.length < most && dateOf(last[0]) === dateOf(r)) last.push(r);
    else out.push([r]);
  }
  return out;
}
