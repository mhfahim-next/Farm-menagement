// The sums behind the summary reports. Pure helpers.
import { addMonths, monthBounds } from "./bill.ts";
import { milkLitres } from "./milk-stock.ts";

const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export type Range = { from: string; to: string };

/** The date buttons on the Reports page. */
export function datePresets(today: string) {
  const month = today.slice(0, 7);
  const yesterday = shift(today, -1);
  return {
    today: { from: today, to: today },
    yesterday: { from: yesterday, to: yesterday },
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
export function milkPerCow(rows: { cattle_id: string | null; record_date: string; quantity_liters: number }[], now: Range): CowMilk[] {
  const cows = new Map<string, { now: Map<string, number>; before: Map<string, number> }>();
  for (const r of rows) {
    if (r.record_date > now.to || r.cattle_id === null) continue; // the herd's milk as one number belongs to no cow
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

type MilkIn = { cattle_id: string | null; record_date: string; session: string; quantity_liters: number };
export type MilkDay = { day: string; morning: number | null; evening: number | null; other: number | null; total: number; /** 0 when not known: some of the milk was written for the herd as a whole. */ cows: number };

const plus = (a: number | null, b: number) => r2((a ?? 0) + b);

/** The whole herd's milk per day, the oldest day first; a milking nobody wrote down stays empty. */
export function milkByDay(rows: MilkIn[]): MilkDay[] {
  const days = new Map<string, MilkDay & { seen: Set<string>; herd: boolean }>();
  for (const r of rows) {
    const d = days.get(r.record_date) ?? { day: r.record_date, morning: null, evening: null, other: null, total: 0, cows: 0, seen: new Set<string>(), herd: false };
    const n = Number(r.quantity_liters);
    const key = r.session === "morning" || r.session === "evening" ? r.session : "other";
    d[key] = plus(d[key], n);
    d.total = plus(d.total, n);
    if (n > 0 && r.cattle_id === null) d.herd = true;
    else if (n > 0 && r.cattle_id !== null) d.seen.add(r.cattle_id);
    days.set(r.record_date, d);
  }
  return [...days.values()].map(({ seen, herd, ...d }) => ({ ...d, cows: herd ? 0 : seen.size })).sort((a, b) => a.day.localeCompare(b.day));
}

/** Averages, best and lowest day. Today is left out until its evening milk is in: half a day isn't a low day. */
export function milkDayStats(days: MilkDay[], today: string) {
  const whole = days.filter((d) => d.day !== today || d.evening !== null);
  const list = whole.length ? whole : days;
  if (list.length === 0) return null;
  const total = list.reduce((s, d) => s + d.total, 0);
  // Only days on which every cow's milk is known.
  const known = list.filter((d) => d.cows > 0);
  const cowDays = known.reduce((s, d) => s + d.cows, 0);
  const by = [...list].sort((a, b) => b.total - a.total);
  return { days: list.length, perDay: r2(total / list.length), perCow: cowDays ? r2(known.reduce((s, d) => s + d.total, 0) / cowDays) : null, best: by[0], lowest: by[by.length - 1] };
}

type MilkSale = { sale_date: string; session?: string | null; quantity: number; unit: string; amount: number; paid_amount: number };
export type MilkBookDay = {
  day: string;
  made: MilkDay | null;
  /** Litres and money of the milk sold; `none` = no milking given. */
  litres: { morning: number | null; evening: number | null; none: number | null; total: number };
  value: { morning: number | null; evening: number | null; none: number | null; total: number };
  received: number;
  due: number;
  /** Older dues buyers paid that day. */
  collected: number;
};

/** The milk account: made, sold and paid, one line per day. */
export function milkBook(milk: MilkIn[], sales: MilkSale[], payments: { pay_date: string; amount: number }[]): MilkBookDay[] {
  const made = new Map(milkByDay(milk).map((d) => [d.day, d]));
  const days = [...new Set([...made.keys(), ...sales.map((s) => s.sale_date), ...payments.map((p) => p.pay_date)])].sort();
  const empty = () => ({ morning: null as number | null, evening: null as number | null, none: null as number | null, total: 0 });
  const out = new Map(days.map((day): [string, MilkBookDay] => [day, { day, made: made.get(day) ?? null, litres: empty(), value: empty(), received: 0, due: 0, collected: 0 }]));
  for (const s of sales) {
    const d = out.get(s.sale_date)!;
    const key = s.session === "morning" || s.session === "evening" ? s.session : "none";
    const [litres, amount, paid] = [milkLitres(Number(s.quantity), s.unit), Number(s.amount), Number(s.paid_amount)];
    d.litres[key] = plus(d.litres[key], litres);
    d.litres.total = plus(d.litres.total, litres);
    d.value[key] = plus(d.value[key], amount);
    d.value.total = plus(d.value.total, amount);
    d.received = plus(d.received, paid);
    d.due = plus(d.due, amount - paid);
  }
  for (const p of payments) {
    const d = out.get(p.pay_date)!;
    d.collected = plus(d.collected, Number(p.amount));
  }
  return [...out.values()];
}

/** Milk sold and its value on an average day with milk or a sale. Today is left out until its evening milk is in. */
export function milkSaleAverage(book: MilkBookDay[], today: string) {
  const days = book.filter((d) => d.made || d.litres.total > 0);
  const whole = days.filter((d) => d.day !== today || (d.made?.evening ?? null) !== null);
  const list = whole.length ? whole : days;
  if (list.length === 0) return null;
  const avg = (pick: (d: MilkBookDay) => number) => r2(list.reduce((s, d) => s + pick(d), 0) / list.length);
  return { litres: avg((d) => d.litres.total), value: avg((d) => d.value.total) };
}

export type MilkMonth = { month: string; litres: number; value: number; cash: number; due: number; collected: number; received: number; /** Owed at the month's end, all earlier months included. */ balance: number };

/**
 * A year of milk sales, one line per month up to the current one, with what was
 * owed when it began. Payments aren't tied to a product, so those of buyers who
 * never bought milk are left out.
 */
export function milkYear(sales: (MilkSale & { buyer_id: string | null })[], payments: { buyer_id: string; pay_date: string; amount: number }[], year: string, today: string) {
  const buyers = new Set(sales.map((s) => s.buyer_id));
  const paid = payments.filter((p) => buyers.has(p.buyer_id));
  const first = `${year}-01-01`;
  const opening = r2(
    sales.filter((s) => s.sale_date < first).reduce((n, s) => n + Number(s.amount) - Number(s.paid_amount), 0) -
      paid.filter((p) => p.pay_date < first).reduce((n, p) => n + Number(p.amount), 0),
  );
  let balance = opening;
  const months: MilkMonth[] = [];
  for (let i = 1; i <= 12; i++) {
    const month = `${year}-${String(i).padStart(2, "0")}`;
    if (month > today.slice(0, 7)) break;
    const sold = sales.filter((s) => s.sale_date.startsWith(month));
    const sum = (pick: (s: MilkSale) => number) => r2(sold.reduce((n, s) => n + pick(s), 0));
    const value = sum((s) => Number(s.amount));
    const cash = sum((s) => Number(s.paid_amount));
    const collected = r2(paid.filter((p) => p.pay_date.startsWith(month)).reduce((n, p) => n + Number(p.amount), 0));
    balance = r2(balance + value - cash - collected);
    months.push({ month, litres: sum((s) => milkLitres(Number(s.quantity), s.unit)), value, cash, due: r2(value - cash), collected, received: r2(cash + collected), balance });
  }
  return { opening, months, closing: balance };
}

type FeedMove = { item_id: string; move_date: string; move_type: "purchase" | "use" | "adjust" | "return"; quantity: number };
export type FeedLine = { item: string; opening: number; bought: number; used: number; /** Sent back, or found more or less when counted. */ other: number; closing: number };

/** Each feed over a range: what there was, what came, what was used, and what is left. Items nothing happened to and that are empty are left out. */
export function feedLines(moves: FeedMove[], range: Range): FeedLine[] {
  const out = new Map<string, FeedLine>();
  for (const m of moves) {
    if (m.move_date > range.to) continue;
    const line = out.get(m.item_id) ?? { item: m.item_id, opening: 0, bought: 0, used: 0, other: 0, closing: 0 };
    const q = Number(m.quantity);
    const change = m.move_type === "use" || m.move_type === "return" ? -q : q;
    line.closing += change;
    if (m.move_date < range.from) line.opening += change;
    else if (m.move_type === "purchase") line.bought += q;
    else if (m.move_type === "use") line.used += q;
    else line.other += change;
    out.set(m.item_id, line);
  }
  const r3 = (n: number) => Math.round(n * 1000) / 1000 + 0;
  return [...out.values()]
    .map((l) => ({ item: l.item, opening: r3(l.opening), bought: r3(l.bought), used: r3(l.used), other: r3(l.other), closing: r3(l.closing) }))
    .filter((l) => l.opening || l.bought || l.used || l.other || l.closing);
}

/**
 * Births in a month: every young animal put in the register, and every calving whose young one
 * is not there (its mother has none born within three days of it). Twins count as two.
 */
export function countBirths(calvings: { cattle_id: string; event_date: string }[], young: { mother_id: string | null; date_of_birth: string | null }[]) {
  const near = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) <= 3 * 86_400_000;
  const unlisted = calvings.filter((c) => !young.some((y) => y.mother_id === c.cattle_id && y.date_of_birth !== null && near(y.date_of_birth, c.event_date))).length;
  return { total: young.length + unlisted, unlisted };
}

export type AnimalSale = { sale_date: string; cattle_id: string | null; flock_id: string | null; module: string | null; unit: string; quantity: number; amount: number; paid_amount: number };
export type SoldAnimal<A, S> = { day: string; /** Unknown when no tag was picked for the sale. */ animal: A | null; /** Missing when it was only marked as sold on its own page. */ sale: S | null; count: number };

/**
 * Animals sold in a range, the first one first: every sale of an animal (hens are sold as "animal"
 * too, but belong to the flock pages), and animals marked as sold without a sale.
 */
export function soldAnimals<A extends { id: string; status: string; left_on?: string | null }, S extends AnimalSale>(animals: A[], sales: S[], range: Range): SoldAnimal<A, S>[] {
  const own = sales.filter((s) => !s.flock_id && s.module !== "layer" && s.module !== "broiler");
  const byId = new Map(animals.map((a) => [a.id, a]));
  const recorded = new Set(own.map((s) => s.cattle_id));
  const within = (day: string) => day >= range.from && day <= range.to;
  return [
    ...own
      .filter((s) => within(s.sale_date))
      .map((sale) => ({ day: sale.sale_date, animal: sale.cattle_id ? (byId.get(sale.cattle_id) ?? null) : null, sale, count: !sale.cattle_id && (sale.unit === "head" || sale.unit === "piece") ? Number(sale.quantity) : 1 })),
    ...animals.filter((a) => a.status === "sold" && a.left_on && within(a.left_on) && !recorded.has(a.id)).map((animal) => ({ day: animal.left_on!, animal, sale: null, count: 1 })),
  ].sort((x, y) => x.day.localeCompare(y.day));
}
