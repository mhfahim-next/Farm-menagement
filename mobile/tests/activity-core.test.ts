import { activityChangedFields, activityDay, activityDetails, activityRoute, activityTime } from "@/lib/activity-core";

const C = "11111111-1111-1111-1111-111111111111";

test("rows open the animal, flock, staff, stock item or team", () => {
  expect(activityRoute({ entity: "cattle", action: "update", record_id: C, info: {} })).toBe(`/animal/${C}`);
  expect(activityRoute({ entity: "cattle", action: "delete", record_id: C, info: {} })).toBeNull();
  expect(activityRoute({ entity: "milk_records", action: "insert", record_id: null, info: { cattle_id: C } })).toBe(`/animal/${C}`);
  expect(activityRoute({ entity: "flock_daily_logs", action: "insert", record_id: "x", info: { flock_id: "f1" } })).toBe("/flock/f1");
  expect(activityRoute({ entity: "inventory_moves", action: "insert", record_id: "x", info: { item_id: "i1" } })).toBe("/stock/i1");
  expect(activityRoute({ entity: "farm_members", action: "update", record_id: null, info: {} })).toBe("/team");
  expect(activityRoute({ entity: "transactions", action: "insert", record_id: "x", info: {} })).toBeNull();
});

test("details, changed fields, day and time", () => {
  expect(activityDetails({ record_type: "deworming", product: "Ivermectin", record_date: "2026-12-01" })).toEqual([
    { kind: "enum", value: "deworming" },
    { kind: "text", value: "Ivermectin" },
    { kind: "date", value: "2026-12-01" },
  ]);
  expect(activityChangedFields(["cattle_id", "quantity_liters", "deleted_at"])).toEqual(["quantity_liters"]);
  expect(activityDay("2026-12-03T20:30:00Z")).toBe("2026-12-04");
  expect(activityTime("2026-12-03T05:10:00Z")).toBe("11:10");
});
