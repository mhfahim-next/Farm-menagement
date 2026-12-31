// Writing down a whole day's feed at once. Pure helpers, unit tested.

export type UseRow = { item_id: string; move_date: string; quantity: number };
/** What was used on each day, by item. */
export type FeedDays = Record<string, Record<string, number>>;

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function feedDays(rows: UseRow[]): FeedDays {
  const out: FeedDays = {};
  for (const r of rows) {
    const day = (out[r.move_date] ??= {});
    day[r.item_id] = r3((day[r.item_id] ?? 0) + Number(r.quantity));
  }
  return out;
}

/** The last day before `day` that something was written for; null when there is none. */
export function dayToCopy(days: FeedDays, day: string): string | null {
  return Object.keys(days).filter((d) => d < day).sort().at(-1) ?? null;
}

/** The feeds given most often come first, then by name. */
export function byHabit<T extends { id: string; name: string }>(items: T[], days: FeedDays): T[] {
  const times = new Map<string, number>();
  for (const day of Object.values(days)) for (const id of Object.keys(day)) times.set(id, (times.get(id) ?? 0) + 1);
  return [...items].sort((a, b) => (times.get(b.id) ?? 0) - (times.get(a.id) ?? 0) || a.name.localeCompare(b.name));
}

/**
 * How many days the last 30 days' use really covers. A feed first given ten days ago was
 * used up in ten days, not in thirty. Never under a week: the first entry is often a sack for several days.
 */
export function usedDays(first: string, today: string): number {
  const days = Math.round((Date.parse(today) - Date.parse(first)) / 86_400_000) + 1;
  return Math.min(30, Math.max(7, days));
}

export type UsedLately = { yesterday: number; today: number; month: number };

/** How much of each item was used yesterday, today and since the first of the month. */
export function usedLately(rows: UseRow[], at: { today: string; yesterday: string; month: string }): Record<string, UsedLately> {
  const out: Record<string, UsedLately> = {};
  for (const r of rows) {
    const u = (out[r.item_id] ??= { yesterday: 0, today: 0, month: 0 });
    const n = Number(r.quantity);
    if (r.move_date === at.today) u.today = r3(u.today + n);
    if (r.move_date === at.yesterday) u.yesterday = r3(u.yesterday + n);
    if (r.move_date >= at.month && r.move_date <= at.today) u.month = r3(u.month + n);
  }
  return out;
}

/** What one unit cost when it was bought, the oldest purchase first. */
export type Price = { day: string; price: number };

/**
 * The price of the last purchase up to `day`, so a later, dearer sack doesn't change what
 * earlier days cost. Used before any purchase was written down: the first price there is.
 */
export function priceOn(prices: Price[] | undefined, day: string): number | null {
  if (!prices?.length) return null;
  const before = prices.filter((p) => p.day <= day); // (findLast is missing on older phones)
  return (before.length ? before[before.length - 1] : prices[0]).price;
}
