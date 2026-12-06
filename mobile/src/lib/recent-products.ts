// Medicines and vaccines the farm used before, newest first, to pick in one tap.

type Row = { record_type: string; record_date: string; product: string | null };

export function recentProducts(rows: Row[], type: string, limit = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of [...rows].sort((a, b) => b.record_date.localeCompare(a.record_date))) {
    const name = r.product?.trim();
    if (r.record_type !== type || !name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= limit) break;
  }
  return out;
}
