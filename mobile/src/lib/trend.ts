// Week-on-week change for the little charts on Home, and month-on-month for Sales.

/** Last 7 days against the 7 before them (series must be oldest first, 14 days long). */
export function weekChange(series: { value: number }[]) {
  const now = series.slice(-7).reduce((s, d) => s + d.value, 0);
  const before = series.slice(-14, -7).reduce((s, d) => s + d.value, 0);
  return { now, before, pct: pctChange(now, before) };
}

/** Whole-number percent change; null when there is nothing to compare with. */
export function pctChange(now: number, before: number) {
  if (!before) return null;
  return Math.round(((now - before) / Math.abs(before)) * 100);
}

/** The same days of last month as this month has had so far (1st → today's date, cut at month end). */
export function sameDaysLastMonth(today: string) {
  const [y, m, d] = today.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
  const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const to = new Date(Date.UTC(y, m - 2, Math.min(d, lastDay))).toISOString().slice(0, 10);
  return { from, to };
}
