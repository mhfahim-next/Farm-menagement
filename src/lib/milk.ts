/** Litres already saved for one milking session of a day. */
export type SessionLitres = { session: string; litres: number };

type Row = { cattle_id: string | null; record_date: string; session: string; quantity_liters: number | string };
export type MilkListDay = { day: string; morning: number | null; evening: number | null; other: number; total: number; cows: number; /** Written (also) as one number for the herd. */ herd: boolean };

/** The latest days with milk, newest first; days of the last week nobody wrote down are listed too, with nothing in them. */
export function milkList(rows: Row[], today: string, week: string[], /** Milk was written down before these rows too. */ earlier = false): MilkListDay[] {
  const days = new Map<string, MilkListDay & { seen: Set<string> }>();
  const blank = (day: string) => ({ day, morning: null, evening: null, other: 0, total: 0, cows: 0, herd: false, seen: new Set<string>() });
  for (const r of rows) {
    const d = days.get(r.record_date) ?? blank(r.record_date);
    const n = Number(r.quantity_liters);
    if (r.session === "morning" || r.session === "evening") d[r.session] = round((d[r.session] ?? 0) + n);
    else d.other = round(d.other + n);
    d.total = round(d.total + n);
    if (r.cattle_id === null) d.herd = true;
    else d.seen.add(r.cattle_id);
    days.set(r.record_date, d);
  }
  // Before the first day written down nothing is missing.
  const first = [...days.keys()].sort()[0];
  for (const day of week) if ((earlier || (first && day >= first)) && day <= today && !days.has(day)) days.set(day, blank(day));
  return [...days.values()].map(({ seen, ...d }) => ({ ...d, cows: seen.size })).sort((a, b) => b.day.localeCompare(a.day));
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Total litres per session. Every session with a saved row is listed, also when it is 0 litres. */
export function litresBySession(rows: { session: string; quantity_liters: number | string }[]): SessionLitres[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.session, (by.get(r.session) ?? 0) + Number(r.quantity_liters));
  return [...by].map(([session, litres]) => ({ session, litres: round(litres) }));
}

/**
 * The totals under the milking sheet, from what is typed so far.
 *
 * The whole-day total is given only when another milking of that day is already
 * saved: in the morning the evening is still to come, so a "day total" would mislead.
 */
export function milkSheetTotal({
  typed,
  session,
  others,
  offSheet = 0,
  herd = null,
}: {
  /** What is in each cow's litres field. */
  typed: string[];
  session: string;
  /** The day's other milkings, already saved. */
  others: SessionLitres[];
  /** Litres saved for this milking from cows no longer on the sheet (sold or dry since). */
  offSheet?: number;
  /** The whole herd's litres of this milking, when they were written as one number: the cows are part of it. */
  herd?: number | null;
}): { litres: number; filled: number; day: number | null; morningMissing: boolean } {
  const litres = typed.filter((v) => v.trim() !== "").map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  const total = Math.max(herd ?? 0, round(litres.reduce((s, n) => s + n, 0) + offSheet));
  return {
    litres: total,
    filled: litres.length,
    day: others.length ? round(others.reduce((s, o) => s + o.litres, 0) + total) : null,
    morningMissing: session === "evening" && !others.some((o) => o.session === "morning"),
  };
}
