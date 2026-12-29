import assert from "node:assert/strict";
import { test } from "node:test";
import { sitePath } from "../../src/lib/safe-path.ts";
import { canonicalHost } from "../../src/lib/site.ts";

test("only paths on this site are followed after signing in", () => {
  for (const ok of ["/dashboard", "/dashboard/milk?date=2026-12-01&x=//y", "/bn/blog#top"]) assert.equal(sitePath(ok), ok);
  for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n//evil.com", "https://evil.com", "javascript:alert(1)", "evil", "", null, undefined]) assert.equal(sitePath(bad), null, String(bad));
});

test("www and the bare name lead to one address; other hosts stay", () => {
  assert.equal(canonicalHost("www.farmflows.app", "https://farmflows.app", false)?.origin, "https://farmflows.app");
  assert.equal(canonicalHost("farmflows.app", "https://www.farmflows.app/", false)?.origin, "https://www.farmflows.app");
  assert.equal(canonicalHost("farmflows.app", "farmflows.app", false), null);
  assert.equal(canonicalHost("localhost:3000", "https://farmflows.app", false), null);
  assert.equal(canonicalHost("x.vercel.app", "https://farmflows.app", false), null);
  assert.equal(canonicalHost("x.vercel.app", "https://farmflows.app", true)?.host, "farmflows.app");
  assert.equal(canonicalHost("farmflows.app", undefined, false), null);
});
