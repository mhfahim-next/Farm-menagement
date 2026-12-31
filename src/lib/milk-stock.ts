// Milk in stock: yesterday's milk + today's milk - sold - used. Pure helpers
// (the database keeps the rule itself: supabase/migrations/20261231000000_milk_stock.sql).

export type MilkMove = { day: string; made: number; sold: number; used: number; counted: number };
export type MilkStockDay = MilkMove & { opening: number; closing: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
/** A litre of milk weighs about 1.03 kg. */
export const milkLitres = (qty: number, unit: string) => (unit === "kg" ? r2(qty / 1.03) : qty);

/** Every day milk came or went, oldest first, with what was there in the morning and in the evening. */
export function milkStockDays(start: number, moves: MilkMove[]): MilkStockDay[] {
  let left = Number(start);
  return [...moves]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((m) => {
      const opening = r2(left);
      const [made, sold, used, counted] = [m.made, m.sold, m.used, m.counted].map(Number);
      left = r2(left + made - sold - used + counted);
      return { day: m.day, made, sold, used, counted, opening, closing: left };
    });
}

/** Litres that can still go out on `day`: later days may already have used some of them. */
export function milkLeftOn(start: number, days: Pick<MilkStockDay, "day" | "closing">[], day: string) {
  const before = days.filter((d) => d.day <= day);
  const now = before.length ? before[before.length - 1].closing : Number(start);
  return Math.max(0, Math.min(now, ...days.filter((d) => d.day > day).map((d) => d.closing)));
}

/** The stock on one day, also when no milk came or went; null before the stock was started. */
export function milkStockOn(from: string, start: number, days: MilkStockDay[], day: string): MilkStockDay | null {
  if (day < from) return null;
  const own = days.find((d) => d.day === day);
  if (own) return own;
  const before = days.filter((d) => d.day < day);
  const left = before.length ? before[before.length - 1].closing : r2(Number(start));
  return { day, made: 0, sold: 0, used: 0, counted: 0, opening: left, closing: left };
}

/** Every day from `from` to `to`, also the quiet ones, but none before the stock was started or after today. */
export function milkStockBetween(start: string, litres: number, days: MilkStockDay[], range: { from: string; to: string }, today: string): MilkStockDay[] {
  const by = new Map(days.map((d) => [d.day, d]));
  const last = days.length && days[days.length - 1].day > today ? days[days.length - 1].day : today;
  const to = range.to < last ? range.to : last;
  const out: MilkStockDay[] = [];
  let day = range.from > start ? range.from : start;
  let left = milkStockOn(start, litres, days, day)!.opening;
  for (; day <= to; day = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10)) {
    const d = by.get(day) ?? { day, made: 0, sold: 0, used: 0, counted: 0, opening: left, closing: left };
    out.push(d);
    left = d.closing;
  }
  return out;
}
