import { matchesFilter } from "@/lib/animal-filters";
import { dryCowIds } from "@/lib/breeding";
import type { DryEvent } from "@/lib/data";
import { overlay } from "@/lib/overlay";
import { flockEntry, isTemporary } from "@/lib/entries";
import { add, flush, mine, retry, type NewEntry, type OutboxEntry, type Store } from "@/lib/outbox-core";
import { breedingEntry } from "@/lib/records";
import { ruleError } from "@/lib/rule-errors";

const mem = (): Store & { v: string | null } => ({ v: null, get() { return this.v; }, set(v) { this.v = v; } });

test("a busy server is tried again, a refusal is not", () => {
  for (const s of [401, 408, 429, 502, 503, 504]) expect(isTemporary({ message: "x" }, s)).toBe(true);
  expect(isTemporary({ message: "" }, 500)).toBe(true);
  expect(isTemporary({ message: "JWT expired", code: "PGRST303" })).toBe(true);
  expect(isTemporary({ message: "canceling statement due to statement timeout", code: "57014" }, 500)).toBe(true);
  expect(isTemporary({ message: "upstream connect error or disconnect" })).toBe(true);
  expect(isTemporary({ message: "x", statusCode: "503" })).toBe(true);
  expect(isTemporary({ message: "internal", code: "XX000" }, 500)).toBe(false);
  expect(isTemporary({ message: "This animal is already sold.", code: "P0001" }, 400)).toBe(false);
  expect(isTemporary({ message: "row-level security", code: "42501" }, 403)).toBe(false);
  expect(isTemporary(null, 503)).toBe(false);
});

test("a refused entry can be sent again", async () => {
  const s = mem();
  add(s, { kind: "milk", farmId: "f", userId: "u", data: { record_date: "2026-12-01", session: "morning", rows: [{ cattle_id: "a", quantity_liters: 5 }] } } as NewEntry, "1", 1);
  await flush(s, "u", async () => ({ error: "Not allowed", network: false }));
  expect(await flush(s, "u", async () => null)).toEqual({ sent: 0, failed: 0, waiting: 0 });
  retry(s, "1");
  expect(await flush(s, "u", async () => null)).toEqual({ sent: 1, failed: 0, waiting: 0 });
  expect(mine(s, "u")).toHaveLength(0);
});

test("the database's rules are worded for people", () => {
  expect(ruleError("MILK_LEFT:160.00")).toEqual({ key: "db.milkLeft", n: 160 });
  expect(ruleError("BIRDS_LEFT:12")).toEqual({ key: "db.birdsLeft", n: 12 });
  expect(ruleError("This animal is already sold.")).toEqual({ key: "db.sold" });
  expect(ruleError("something else")).toBeNull();
});

test("broken eggs can't be more than the eggs", () => {
  expect(flockEntry("f", "2026-12-01", { eggs: "10", broken: "11", mortality: "", culled: "", feed: "" }, false)).toEqual({ ok: false, error: "entry.err.broken" });
});

test("a positive check keeps the date the vet gave", () => {
  const i = { cattleId: "c", species: "cattle", type: "pregnancy_check", date: "2026-12-01", semen: "", technician: "", cost: "", heatSigns: [], result: "positive", expected: "2027-05-01", notes: "", calfTag: "", calfName: "", calfCategory: "" };
  const r = breedingEntry(i, "2026-12-27", null);
  expect(r.ok && r.entry.expected_calving_date).toBe("2027-05-01");
  const neg = breedingEntry({ ...i, result: "negative" }, "2026-12-27", null);
  expect(neg.ok && neg.entry.expected_calving_date).toBeNull();
  expect(breedingEntry({ ...i, expected: "soon" }, "2026-12-27", null)).toEqual({ ok: false, error: "rec.err.date" });
});

test("a dry-off still waiting on the phone counts at once, and so does deleting it", () => {
  const entry = (id: string, x: object) => ({ id, createdAt: 1, error: null, farmId: "f", userId: "u", ...x }) as unknown as OutboxEntry;
  const dryOff = entry("1", { kind: "breeding", data: { id: "e1", cattle_id: "a", event_type: "dry_off", event_date: "2026-12-01", label: "x" } });
  const dry = (saved: object[] | null, entries: OutboxEntry[]) => [...dryCowIds(overlay("dryoff.f", saved, entries) as DryEvent[], "2026-12-27")];
  expect(dry(null, [dryOff])).toEqual(["a"]);
  const saved = [{ id: "e2", cattle_id: "b", event_type: "dry_off", event_date: "2026-12-01" }];
  expect(dry(saved, [dryOff]).sort()).toEqual(["a", "b"]);
  expect(dry(saved, [entry("2", { kind: "delete", data: { table: "breeding_events", id: "e2", label: "x" } })])).toEqual([]);
  const ctx = { milking: ["cow"], males: [], pregnant: new Set<string>(), dry: new Set(["b"]), today: "2026-12-27" };
  expect(matchesFilter({ id: "b", category: "cow", sex: "female", date_of_birth: null }, "milking", ctx)).toBe(false);
});
