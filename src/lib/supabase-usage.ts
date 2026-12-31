// Supabase usage for the super admin: plan limits, the billing cycle and reading
// the Management API's usage meters. Pure helpers (no imports), tested in tests/unit.

export type UsagePlan = "free" | "pro";
export type UsageKey = "db" | "files" | "egress" | "cached" | "users";

const MB = 1_000_000;
const GB = 1_000 * MB;

/** What each plan includes (supabase.com/docs/guides/platform/billing-on-supabase, December 2026). */
export const LIMITS: Record<UsagePlan, Record<UsageKey, number>> = {
  free: { db: 500 * MB, files: GB, egress: 5 * GB, cached: 5 * GB, users: 50_000 },
  pro: { db: 8 * GB, files: 100 * GB, egress: 250 * GB, cached: 250 * GB, users: 100_000 },
};

/** From here on a meter is shown as "watch this". */
export const WARN_AT = 80;

export function usageLevel(used: number, limit: number): { pct: number; level: "ok" | "warn" | "over" } {
  const pct = limit > 0 ? (used / limit) * 100 : 0;
  return { pct, level: pct >= 100 ? "over" : pct >= WARN_AT ? "warn" : "ok" };
}

/** The day (UTC) the running billing cycle started; the 31st becomes the last day of a shorter month. */
export function cycleStart(now: Date, day: number): string {
  const at = (month: number) => {
    const last = new Date(Date.UTC(now.getUTCFullYear(), month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(now.getUTCFullYear(), month, Math.min(day, last)));
  };
  const start = at(now.getUTCMonth());
  return (start <= now ? start : at(now.getUTCMonth() - 1)).toISOString().slice(0, 10);
}

/** 1.2 GB, 340 MB, 12 KB as a number and its unit. */
export function bytesOf(n: number): { value: number; digits: number; unit: "KB" | "MB" | "GB" } {
  if (n >= GB) return { value: n / GB, digits: 2, unit: "GB" };
  if (n >= MB) return { value: n / MB, digits: n >= 100 * MB ? 0 : 1, unit: "MB" };
  return { value: n / 1000, digits: 0, unit: "KB" };
}

/** A usage meter's answer: the whole amount and each variant's; null when it isn't what we know. */
export function readMeter(body: unknown): { total: number; variants: Record<string, number> } | null {
  const summary = (body as { data?: { attributes?: { summary?: { quantity?: unknown; variants?: unknown } } } } | null)?.data?.attributes?.summary;
  if (typeof summary?.quantity !== "number" || !Number.isFinite(summary.quantity)) return null;
  const variants: Record<string, number> = {};
  if (Array.isArray(summary.variants)) for (const v of summary.variants as { variant?: unknown; quantity?: unknown }[]) if (typeof v?.variant === "string" && typeof v.quantity === "number") variants[v.variant] = v.quantity;
  return { total: summary.quantity, variants };
}

export type MeterError = "noToken" | "noOrg" | "denied" | "notOpen" | "notFound" | "failed";
export type CycleUsage = { egress: number; cached: number; users: number } | { error: MeterError };

/** This billing cycle's traffic and active users from Supabase itself (an alpha API: any surprise is an error, never a wrong number). */
export async function cycleUsage({ token, org, from, now, get = fetch }: { token?: string; org: string | null; from: string; now: Date; get?: typeof fetch }): Promise<CycleUsage> {
  if (!token) return { error: "noToken" };
  if (!org) return { error: "noOrg" };
  const query = new URLSearchParams({ start_at: `${from}T00:00:00Z`, end_at: now.toISOString() });
  const meter = async (name: string) => {
    const res = await get(`https://api.supabase.com/v2/organizations/${encodeURIComponent(org)}/usage/meters/${name}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    // The token is fine, but Supabase hasn't opened this alpha API for the organization ("This endpoint is not available yet.").
    if (res.status === 403 && /not available yet/i.test(await res.clone().text())) throw "notOpen";
    if (res.status === 401 || res.status === 403) throw "denied";
    if (res.status === 404) throw "notFound";
    const read = res.ok ? readMeter(await res.json()) : null;
    if (!read) throw "failed";
    return read;
  };
  try {
    const [egress, users] = await Promise.all([meter("egress"), meter("monthly_active_users")]);
    const cached = egress.variants.cached ?? 0;
    return { egress: egress.variants.uncached ?? egress.total - cached, cached, users: users.total };
  } catch (e) {
    return { error: e === "denied" || e === "notOpen" || e === "notFound" ? e : "failed" };
  }
}
