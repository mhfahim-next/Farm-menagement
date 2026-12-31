import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedWidgets, cleanLayout, countKinds, lonelyHalves, moveWidget, startingLayout, WIDGET_IDS, WIDGETS } from "../../src/lib/widgets.ts";

const dairy = { has_dairy: true, has_layer: false };
const layer = { has_dairy: false, has_layer: true };
const farms = [dairy, layer, { has_dairy: true, has_layer: true }, { has_dairy: false, has_layer: false, has_fattening: true }, { has_dairy: false, has_layer: false, has_goat: true }, { has_dairy: false, has_layer: false, has_broiler: true }];

test("the starting layout: only allowed widgets, none twice, and no hole in the rows of numbers", () => {
  assert.deepEqual(startingLayout(dairy, "owner"), ["quick", "milktoday", "moneynow", "owedtome", "iowe", "todo", "milk7", "lowstock"]);
  for (const farm of farms)
    for (const role of ["owner", "manager", "worker", "viewer"]) {
      const list = startingLayout(farm, role);
      assert.deepEqual(cleanLayout(list, farm, role), list);
      assert.equal(list.filter((id) => WIDGETS[id].size === "half").length % 2, 0, JSON.stringify([farm, role]));
    }
});

test("wages and attendance are for managers, writing buttons for staff", () => {
  assert.ok(allowedWidgets(dairy, "manager").includes("wagesdue"));
  assert.ok(!allowedWidgets(dairy, "worker").some((id) => id === "wagesdue" || id === "present"));
  assert.ok(!allowedWidgets(dairy, "viewer").includes("quick"));
  assert.ok(!allowedWidgets(layer, "owner").some((id) => id.startsWith("milk")));
});

test("a saved layout loses repeats, unknown names and what the farm no longer keeps", () => {
  assert.deepEqual(cleanLayout(["milk30", "milk30", "nonsense", 7, "eggs7", "todo"], dairy, "owner"), ["milk30", "todo"]);
  assert.deepEqual(cleanLayout([], dairy, "owner"), []);
});

test("moving a widget", () => {
  assert.deepEqual(moveWidget(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveWidget(["a", "b", "c"], 2, 1), ["a", "c", "b"]);
  assert.deepEqual(moveWidget(["a", "b"], 0, -1), ["a", "b"]);
});

test("a number alone in its row takes the whole row", () => {
  assert.deepEqual([...lonelyHalves(["quick", "milktoday", "moneynow", "iowe", "todo", "cattle"])], ["iowe", "cattle"]);
  assert.equal(lonelyHalves(["milktoday", "moneynow", "milk7"]).size, 0);
});

test("the herd by type: in the list's order, young bulls apart, an unknown birthday is a grown bull", () => {
  const a = (category: string, date_of_birth: string | null = null) => ({ category, date_of_birth });
  const list = countKinds([a("bull", "2026-06-01"), a("cow"), a("bull"), a("heifer", "2026-10-01"), a("cow"), a("bull", "2025-12-29"), a("ox")], ["cow", "heifer", "bull"], "2026-12-29");
  assert.deepEqual(list.map((k) => [k.category, k.calf, k.n]), [["cow", false, 2], ["heifer", false, 1], ["bull", false, 2], ["bull", true, 1], ["ox", false, 1]]);
  assert.deepEqual(countKinds([], ["cow"], "2026-12-29"), []);
});

test("the database keeps at most 60 widgets a page, so there can't be more to choose from", () => {
  assert.ok(WIDGET_IDS.length <= 60, String(WIDGET_IDS.length));
});
