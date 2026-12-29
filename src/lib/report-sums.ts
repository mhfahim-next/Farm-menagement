// The sums behind the summary reports. Pure helpers.
import { addMonths, monthBounds } from "./bill.ts";

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export type Range = { from: string; to: string };

/** The date buttons on the Reports page. */
export function datePresets(today: string) {
  const month = today.slice(0, 7);
  return {
    last30: { from: shift(today, -29), to: today },
    thisMonth: { from: `${month}-01`, to: today },
    lastMonth: monthBounds(addMonths(month, -1))!,
    thisYear: { from: `${today.slice(0, 4)}-01-01`, to: today },
  } satisfies Record<string, Range>;
}

/**
 * A month and the one before it. A month that is still running is compared with
 * the same days of the month before, not with all of it.
 */
export function monthPair(month: string, today: string): { now: Range; before: Range; partial: boolean } {
  const full = monthBounds(month)!;
  const prev = monthBounds(addMonths(month, -1))!;
  if (full.to <= today) return { now: full, before: prev, partial: false };
  const upTo = `${prev.from.slice(0, 8)}${today.slice(8, 10)}`;
  return { now: { from: full.from, to: today }, before: { from: prev.from, to: upTo < prev.to ? upTo : prev.to }, partial: true };
}

/** As many days as the range has, right before it. */
export function rangeBefore({ from, to }: Range): Range {
  return { from: shift(from, -daysBetween(from, to) - 1), to: shift(from, -1) };
}

export type Aged = { d30: number; d60: number; older: number; total: number };

/**
 * How old a due is: payments clear the oldest entries first, so what is left is for
 * the newest. Anything no entry explains (a due from before the app) counts as old.
 */
export function ageDue(due: number, entries: { day: string; owed: number }[], today: string): Aged {
  const out = { d30: 0, d60: 0, older: 0, total: r2(Math.max(0, due)) };
  let rest = out.total;
  for (const e of [...entries].sort((a, b) => b.day.localeCompare(a.day))) {
    if (rest <= 0) break;
    const part = Math.min(rest, e.owed);
    if (part <= 0) continue;
    const age = daysBetween(e.day, today);
    const key = age <= 30 ? "d30" : age <= 60 ? "d60" : "older";
    out[key] = r2(out[key] + part);
    rest = r2(rest - part);
  }
  out.older = r2(out.older + rest);
  return out;
}

/** What all of them owed together at the end of a day; one who paid ahead doesn't lower the others. */
export function duesAt(rows: { who: string; day: string; due: number }[], day: string) {
  const by = new Map<string, number>();
  for (const r of rows) if (r.day <= day) by.set(r.who, (by.get(r.who) ?? 0) + r.due);
  return r2([...by.values()].reduce((s, n) => s + Math.max(0, r2(n)), 0));
}

export type CowMilk = { cow: string; days: number; total: number; avg: number; best: number; before: number | null };

/** Milk per cow in a range, the best average first, with her average in the days before. */
export function milkPerCow(rows: { cattle_id: string; record_date: string; quantity_liters: number }[], now: Range): CowMilk[] {
  const cows = new Map<string, { now: Map<string, number>; before: Map<string, number> }>();
  for (const r of rows) {
    if (r.record_date > now.to) continue;
    const c = cows.get(r.cattle_id) ?? { now: new Map(), before: new Map() };
    const days = r.record_date >= now.from ? c.now : c.before;
    days.set(r.record_date, (days.get(r.record_date) ?? 0) + Number(r.quantity_liters));
    cows.set(r.cattle_id, c);
  }
  const sum = (m: Map<string, number>) => [...m.values()].reduce((s, n) => s + n, 0);
  return [...cows]
    .filter(([, c]) => c.now.size > 0)
    .map(([cow, c]) => ({
      cow,
      days: c.now.size,
      total: r2(sum(c.now)),
      avg: r2(sum(c.now) / c.now.size),
      best: r2(Math.max(...c.now.values())),
      before: c.before.size ? r2(sum(c.before) / c.before.size) : null,
    }))
    .sort((a, b) => b.avg - a.avg || b.total - a.total);
}

/** Spending per category and month, the biggest category first. */
export function costsByMonth(rows: { txn_date: string; category: string; amount: number }[]) {
  const months = [...new Set(rows.map((r) => r.txn_date.slice(0, 7)))].sort();
  const by = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const c = by.get(r.category) ?? new Map<string, number>();
    const m = r.txn_date.slice(0, 7);
    c.set(m, r2((c.get(m) ?? 0) + Number(r.amount)));
    by.set(r.category, c);
  }
  const total = r2(rows.reduce((s, r) => s + Number(r.amount), 0));
  const lines = [...by]
    .map(([category, c]) => {
      const sum = r2([...c.values()].reduce((s, n) => s + n, 0));
      return { category, months: months.map((m) => c.get(m) ?? 0), total: sum, share: total > 0 ? Math.round((sum / total) * 1000) / 10 : 0 };
    })
    .sort((a, b) => b.total - a.total);
  return { months, lines, total };
}

/** Animals on the farm at the end of a day. */
export function herdAt(animals: { status: string; left_on?: string | null; purchase_date: string | null; date_of_birth: string | null; created_at: string }[], day: string) {
  return animals.filter((a) => (a.purchase_date ?? a.date_of_birth ?? a.created_at.slice(0, 10)) <= day && (a.status === "active" || (a.left_on ? a.left_on > day : false))).length;
}

/** Adds up summaries of several months (numbers only; the first one's month is kept). */
export function addSummaries<T extends { month: string }>(rows: T[]): T | null {
  if (rows.length === 0) return null;
  const out: Record<string, unknown> = { ...rows[0] };
  for (const r of rows.slice(1)) for (const [k, v] of Object.entries(r)) if (k !== "month") out[k] = Number(out[k] ?? 0) + Number(v ?? 0);
  return out as T;
}
