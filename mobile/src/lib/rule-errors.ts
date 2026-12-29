// The database's own rules, worded for people. The website has the same list
// (src/lib/form.ts); anything else is shown as the server says it.

const RULES = {
  "This animal is already sold.": "db.sold",
  "This animal had already left the farm on that day.": "db.left",
  "The date is in the future.": "rec.err.future",
  "More broken eggs than eggs.": "entry.err.broken",
} as const;

export type RuleKey = (typeof RULES)[keyof typeof RULES] | "db.birdsLeft" | "db.milkLeft" | "db.milkUsed";

export function ruleError(message: string | null | undefined): { key: RuleKey; n?: number } | null {
  if (!message) return null;
  const birds = /BIRDS_LEFT:(\d+)/.exec(message);
  if (birds) return { key: "db.birdsLeft", n: Number(birds[1]) };
  const milk = /MILK_(LEFT|USED):([\d.]+)/.exec(message);
  if (milk) return { key: milk[1] === "LEFT" ? "db.milkLeft" : "db.milkUsed", n: Number(milk[2]) };
  const rule = (Object.keys(RULES) as (keyof typeof RULES)[]).find((r) => message.includes(r));
  return rule ? { key: RULES[rule] } : null;
}
