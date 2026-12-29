import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { allRowsFetch, fixedOrder } from "../../src/lib/all-rows.ts";
import { strictReads } from "../../src/lib/supabase/strict-reads.ts";

/** A pretend database API: `total` rows, at most 1000 for each request. */
function api(total: number, log: URL[] = []) {
  return (async (input: string | URL) => {
    const url = new URL(String(input));
    log.push(url);
    const from = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(1000, Number(url.searchParams.get("limit") ?? 1000));
    const rows = Array.from({ length: Math.max(0, Math.min(limit, total - from)) }, (_, i) => ({ id: from + i }));
    return new Response(JSON.stringify(rows), { headers: { "content-type": "application/json", "content-range": rows.length ? `${from}-${from + rows.length - 1}/*` : "*/*" } });
  }) as typeof fetch;
}
const client = (f: typeof fetch) => createClient("http://db.test", "key", { global: { fetch: allRowsFetch(f) }, auth: { persistSession: false } });

test("a list longer than the server's limit comes back whole, once each", async () => {
  for (const n of [0, 999, 1000, 1001, 3500]) {
    const { data, error } = await client(api(n)).from("milk_records").select("*").eq("farm_id", "x").order("record_date");
    assert.equal(error, null);
    assert.equal(data!.length, n);
    assert.equal(new Set(data!.map((r) => r.id)).size, n);
  }
});

test("a smaller limit is kept, a bigger one is reached", async () => {
  const log: URL[] = [];
  assert.equal((await client(api(5000, log)).from("sales").select("*").limit(80)).data!.length, 80);
  assert.equal(log.length, 1);
  assert.equal((await client(api(5000)).from("sales").select("*").limit(2500)).data!.length, 2500);
});

test("pages have a fixed order", async () => {
  assert.equal(fixedOrder("milk_records", "record_date.desc"), "record_date.desc,id");
  assert.equal(fixedOrder("staff_payments", "pay_month.asc,id.asc"), "pay_month.asc,id.asc");
  assert.equal(fixedOrder("flock_stats", null), "flock_id");
  const log: URL[] = [];
  await client(api(10, log)).from("sales").select("*").order("sale_date").range(0, 999);
  assert.equal(log[0].searchParams.get("order"), "sale_date.asc,id");
});

test("a page fails when the database can't be read, but not when it refuses", async () => {
  const answer = (status: number) => (async () => new Response(JSON.stringify({ message: "no", code: "x" }), { status, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  await assert.rejects(async () => await strictReads(client(answer(500))).from("sales").select("*").eq("a", "b").order("c").maybeSingle(), /Could not read sales/);
  const refused = await strictReads(client(answer(400))).from("sales").select("*").eq("a", "b");
  assert.equal(refused.error?.message, "no");
  const whole = await strictReads(client(api(3))).from("sales").select("*");
  assert.equal(whole.data!.length, 3);
});
