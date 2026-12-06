import { strict as assert } from "node:assert";
import { test } from "node:test";
import { dbError } from "../../src/lib/form.ts";

const t = ((k: string) => k) as unknown as Parameters<typeof dbError>[0];

test("dbError: a number too big for its column gets the plain range message, not Postgres' English", () => {
  assert.equal(dbError(t, { code: "22003", message: "numeric field overflow" }), "common.dbRange");
  assert.equal(dbError(t, { code: "23514", message: "new row violates check constraint" }), "common.dbRange");
  assert.equal(dbError(t, { code: "23505", message: "duplicate key" }), "common.dbDuplicate");
});
