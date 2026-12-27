/** Litres already saved for one milking session of a day. */
export type SessionLitres = { session: string; litres: number };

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
}: {
  /** What is in each cow's litres field. */
  typed: string[];
  session: string;
  /** The day's other milkings, already saved. */
  others: SessionLitres[];
  /** Litres saved for this milking from cows no longer on the sheet (sold or dry since). */
  offSheet?: number;
}): { litres: number; filled: number; day: number | null; morningMissing: boolean } {
  const litres = typed.filter((v) => v.trim() !== "").map(Number).filter((n) => Number.isFinite(n) && n >= 0);
  const total = round(litres.reduce((s, n) => s + n, 0) + offSheet);
  return {
    litres: total,
    filled: litres.length,
    day: others.length ? round(others.reduce((s, o) => s + o.litres, 0) + total) : null,
    morningMissing: session === "evening" && !others.some((o) => o.session === "morning"),
  };
}
