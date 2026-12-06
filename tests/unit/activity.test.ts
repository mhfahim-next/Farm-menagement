import { test } from "node:test";
import assert from "node:assert/strict";
import { activityChangedFields, activityDay, activityDetails, activityHref, activityTime } from "../../src/lib/activity.ts";

const C = "11111111-1111-1111-1111-111111111111";

test("links go to the animal, flock, staff or stock item", () => {
  assert.equal(activityHref({ entity: "cattle", action: "insert", record_id: C, info: {} }), `/dashboard/cattle/${C}`);
  assert.equal(activityHref({ entity: "cattle", action: "delete", record_id: C, info: {} }), null);
  assert.equal(activityHref({ entity: "milk_records", action: "insert", record_id: null, info: { cattle_id: C } }), `/dashboard/cattle/${C}`);
  assert.equal(activityHref({ entity: "flock_daily_logs", action: "insert", record_id: "x", info: { flock_id: "f1" } }), "/dashboard/flocks/f1");
  assert.equal(activityHref({ entity: "staff_payments", action: "insert", record_id: "x", info: { staff_id: "s1" } }), "/dashboard/staff/s1");
  assert.equal(activityHref({ entity: "farm_members", action: "update", record_id: null, info: {} }), "/dashboard/settings");
  assert.equal(activityHref({ entity: "transactions", action: "insert", record_id: "x", info: { amount: 5 } }), null);
});

test("details pick the tag, kind, product, litres, money and day", () => {
  assert.deepEqual(activityDetails({ tag_number: "A-1", name: "Lali" }), [{ kind: "text", value: "A-1" }]);
  assert.deepEqual(activityDetails({ name: "Lali" }), [{ kind: "text", value: "Lali" }]);
  assert.deepEqual(activityDetails({ record_type: "deworming", product: "Ivermectin", record_date: "2026-12-01", cost: 50 }), [
    { kind: "enum", value: "deworming" },
    { kind: "text", value: "Ivermectin" },
    { kind: "date", value: "2026-12-01" },
  ]);
  assert.deepEqual(activityDetails({ session: "morning", quantity_liters: 12.5 }), [
    { kind: "enum", value: "morning" },
    { kind: "litres", value: 12.5 },
  ]);
  assert.deepEqual(activityDetails({ amount: "1500.00", type: "expense" }), [
    { kind: "enum", value: "expense" },
    { kind: "money", value: 1500 },
  ]);
  assert.deepEqual(activityDetails({}), []);
});

test("changed fields leave out ids and bookkeeping", () => {
  assert.deepEqual(activityChangedFields(["cattle_id", "deleted_at", "id", "name", "quantity_liters"]), ["name", "quantity_liters"]);
  assert.deepEqual(activityChangedFields(null), []);
});

test("day and time are in Bangladesh time", () => {
  assert.equal(activityDay("2026-12-03T20:30:00Z"), "2026-12-04");
  assert.equal(activityDay("2026-12-03T05:00:00+00:00"), "2026-12-03");
  assert.equal(activityTime("2026-12-03T05:10:00Z"), "11:10");
});
