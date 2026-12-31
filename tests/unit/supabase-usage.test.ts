import { test } from "node:test";
import assert from "node:assert/strict";
import { bytesOf, cycleStart, cycleUsage, readMeter, usageLevel } from "../../src/lib/supabase-usage.ts";

test("the billing cycle starts on its day, also across months and years", () => {
  const at = (iso: string, day: number) => cycleStart(new Date(iso), day);
  assert.equal(at("2026-12-31T10:00:00Z", 1), "2026-12-01");
  assert.equal(at("2026-12-13T23:59:00Z", 14), "2026-11-14");
  assert.equal(at("2026-12-14T00:00:00Z", 14), "2026-12-14");
  assert.equal(at("2027-01-05T00:00:00Z", 20), "2026-12-20");
  assert.equal(at("2027-03-01T00:00:00Z", 31), "2027-02-28");
  assert.equal(at("2027-02-28T05:00:00Z", 31), "2027-02-28");
});

test("levels and sizes", () => {
  assert.deepEqual([79.9, 80, 100].map((n) => usageLevel(n, 100).level), ["ok", "warn", "over"]);
  assert.deepEqual(bytesOf(4_100_000_000), { value: 4.1, digits: 2, unit: "GB" });
  assert.deepEqual([bytesOf(120_000_000).unit, bytesOf(1500).unit], ["MB", "KB"]);
});

const answer = (quantity: number, variants: [string, number][] = []) => ({ data: { type: "organization_usage_meter", id: "x", attributes: { summary: { quantity, breakdown: [], variants: variants.map(([variant, q]) => ({ variant, quantity: q, breakdown: [] })) }, buckets: [] } } });

test("a meter is read, anything else is refused", () => {
  assert.deepEqual(readMeter(answer(5, [["cached", 2]])), { total: 5, variants: { cached: 2 } });
  for (const bad of [null, {}, { data: [] }, { data: { attributes: { summary: { quantity: "5" } } } }]) assert.equal(readMeter(bad), null);
});

test("traffic and users of the cycle, and what went wrong", async () => {
  const asked: string[] = [];
  const get = (status: number, body?: unknown) => (async (url: string, init: RequestInit) => {
    asked.push(url);
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer t");
    return new Response(JSON.stringify(body ?? (url.includes("/egress") ? answer(9, [["uncached", 6], ["cached", 3]]) : answer(42))), { status });
  }) as unknown as typeof fetch;
  const base = { token: "t", org: "my-org", from: "2026-12-01", now: new Date("2026-12-31T10:00:00Z") };
  assert.deepEqual(await cycleUsage({ ...base, get: get(200) }), { egress: 6, cached: 3, users: 42 });
  assert.match(asked[0], /organizations\/my-org\/usage\/meters\/egress\?start_at=2026-12-01T00%3A00%3A00Z&end_at=2026-12-31T10/);
  assert.deepEqual(await cycleUsage({ ...base, get: get(403) }), { error: "denied" });
  assert.deepEqual(await cycleUsage({ ...base, get: get(403, { error: { code: "forbidden", description: "This endpoint is not available yet.", message: "Forbidden" } }) }), { error: "notOpen" });
  assert.deepEqual(await cycleUsage({ ...base, get: get(404) }), { error: "notFound" });
  assert.deepEqual(await cycleUsage({ ...base, get: get(200, {}) }), { error: "failed" });
  assert.deepEqual(await cycleUsage({ ...base, get: (async () => { throw new Error("offline"); }) as unknown as typeof fetch }), { error: "failed" });
  assert.deepEqual(await cycleUsage({ ...base, token: undefined }), { error: "noToken" });
  assert.deepEqual(await cycleUsage({ ...base, org: null }), { error: "noOrg" });
});
