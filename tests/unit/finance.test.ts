import assert from "node:assert/strict";
import { test } from "node:test";
import { entryChoices, expenseForm, guideHref, ledgerHref, moneyFlow, onCredit, profitTabKey } from "../../src/lib/finance.ts";

const dairy = { has_dairy: true, has_layer: false };
const layer = { has_dairy: false, has_layer: true };
const day = (x: object) => ({ cash_open: 0, cash_in: 0, cash_out: 0, cash_close: 0, bank_open: 0, bank_in: 0, bank_out: 0, bank_close: 0, ...x });

test("cash and bank together: start + came − went = end", () => {
  const f = moneyFlow([day({ cash_open: 10800, cash_in: 1925, cash_out: 2100, cash_close: 10625, bank_in: 10000, bank_out: 3000, bank_close: 7000 })], 0);
  assert.deepEqual(f, { open: 10800, came: 11925, went: 5100, close: 17625 });
});

test("cash put in the bank neither came in nor went out", () => {
  const f = moneyFlow([day({ cash_open: 1000, cash_out: 600, cash_close: 400, bank_in: 600, bank_close: 600 }), day({ cash_open: 400, cash_in: 50.1, cash_close: 450.1, bank_open: 600, bank_close: 600 })], 600)!;
  assert.deepEqual(f, { open: 1000, came: 50.1, went: 0, close: 1050.1 });
  assert.equal(moneyFlow([], 0), null);
});

test("credit: only what was not paid on the spot; an old purchase without a paid amount was paid", () => {
  assert.equal(onCredit([{ total: 4964, paid: 0 }, { total: 800, paid: 800 }, { total: 500, paid: null }, { total: null, paid: null }]), 4964);
});

const options = [
  ["Milk sales", "income"], ["Egg sales", "income"], ["Manure sales", "income"], ["Feed", "expense"], ["Labour", "expense"],
  ["Breeding & AI", "expense"], ["Chicks / pullets", "expense"], ["Transport", "expense"], ["My own", "expense"],
].map(([value, t]) => ({ value, label: value, meta: { txn_type: t as "income" | "expense" } }));
const names = (c: ReturnType<typeof entryChoices>) => [c.direct.map((x) => x.value), c.guided.map((x) => x.value)];

test("an expense never offers a sale, and an income never offers a cost", () => {
  assert.deepEqual(names(entryChoices(options, "expense", dairy)), [["Feed", "Labour", "Breeding & AI", "Transport", "My own"], []]);
  assert.deepEqual(names(entryChoices(options, "income", dairy)), [["Manure sales"], ["Milk sales"]]);
  assert.deepEqual(names(entryChoices(options, "expense", layer)), [["Feed", "Labour", "Chicks / pullets", "Transport", "My own"], []]);
});

test("feed, medicine, breeding and wages open their own form; a worker never sees the staff's pay", () => {
  assert.deepEqual(["Feed", "Medicine & vet", "Breeding & AI", "Labour", "Transport"].map((c) => expenseForm(c, true)), ["feed", "medicine", "breeding", "labour", null]);
  assert.equal(expenseForm("Labour", false), null);
});

test("an edited entry keeps its category; sales have their own page", () => {
  assert.ok(names(entryChoices(options, "expense", layer, "Breeding & AI"))[0].includes("Breeding & AI"));
  assert.ok(!names(entryChoices(options, "expense", layer))[0].includes("Breeding & AI"));
  assert.equal(guideHref("Milk sales"), "/dashboard/sales/new?product=milk");
  assert.equal(guideHref("Feed"), null);
});

test("a hand-written entry opens for correcting; the first profit tab is named after the farm", () => {
  assert.equal(ledgerHref({ source: "manual", source_id: "x", ref_id: null }), "/dashboard/finance/x/edit");
  assert.deepEqual([dairy, layer, { has_dairy: true, has_layer: true }, { has_dairy: false, has_layer: false }].map(profitTabKey), ["profit.titleMilk", "profit.titleEggs", "profit.titleBoth", "profit.title"]);
});
