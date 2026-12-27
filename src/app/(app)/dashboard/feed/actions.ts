"use server";

import { revalidatePath } from "next/cache";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { loadFeedPlans, loadFeedRule } from "@/lib/feed-data";
import { FEED_PARTS, feedLinks, kgPerUnit, type FeedLink, type FeedPart } from "@/lib/feed-stock";
import { loadFeedStock, takeFeed } from "@/lib/feed-stock-data";
import { dbError, num, str } from "@/lib/form";
import { today } from "@/lib/format";
import { FEED_KEYS, FEED_PRESETS, FEED_SPEC, type FeedPreset, type FeedRule } from "@/lib/feed-plan";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

async function store(rule: FeedRule | null) {
  const ctx = await requireRole(MANAGERS);
  const { supabase, farm, user } = ctx;
  const { error } = rule
    ? await supabase.from("feed_settings").upsert({ farm_id: farm.id, rule, updated_at: new Date().toISOString(), updated_by: user.id })
    : await supabase.from("feed_settings").delete().eq("farm_id", farm.id);
  revalidatePath("/dashboard/feed");
  revalidatePath("/dashboard/cattle/[id]", "page");
  return error?.message ?? null;
}

/** Saves the farm's own feeding rule from the form (every number checked against its limits). */
export async function saveFeedRule(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const rule = {} as FeedRule;
  for (const k of FEED_KEYS) {
    const raw = formData.get(k);
    const v = Number(typeof raw === "string" ? raw.replace(",", ".") : NaN);
    const s = FEED_SPEC[k];
    if (!Number.isFinite(v) || v < s.min || v > s.max) return { error: t("feed.err.range", { field: t(`feed.f.${k}`), min: s.min, max: s.max }) };
    rule[k] = v;
  }
  if (rule.firstLitres > 0 !== rule.firstKg > 0) return { error: t("feed.err.first") };
  const error = await store(rule);
  return error ? { error } : { success: t("feed.saved") };
}

/** Starts from one of the source rules (keeps the farm's roughage, water and other settings). */
export async function applyFeedPreset(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const name = formData.get("preset") as FeedPreset;
  if (!(name in FEED_PRESETS)) return { error: t("feed.err.preset") };
  const ctx = await requireRole(MANAGERS);
  const { rule } = await loadFeedRule(ctx);
  const error = await store({ ...rule, ...FEED_PRESETS[name] });
  return error ? { error } : { success: t("feed.saved") };
}

/** Back to the FarmFlows default rule. */
export async function resetFeedRule(): Promise<ActionState> {
  const { t } = await getI18n();
  const error = await store(null);
  return error ? { error } : { success: t("feed.resetDone") };
}

/**
 * Which stock items the cattle eat, and whether each day's feed may be taken
 * off the stock without anyone pressing. Only the owner decides this (the
 * database refuses anyone else too).
 */
export async function saveFeedStock(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, farm } = await requireRole(["owner"]);
  const { t } = await getI18n();
  const { data: items } = await supabase.from("inventory_items").select("id, name, unit, unit_kg").eq("farm_id", farm.id);
  const links: FeedLink[] = [];
  const sum = new Map<FeedPart, number>();
  for (const i of items ?? []) {
    const part = str(formData, `part_${i.id}`) as FeedPart | null;
    if (!part || !FEED_PARTS.includes(part)) continue;
    if (!kgPerUnit(i as never)) return { error: t("feedStock.errUnit", { item: i.name }) };
    const share = num(formData, `share_${i.id}`) ?? 100;
    if (share <= 0 || share > 100) return { error: t("feedStock.errShare") };
    sum.set(part, (sum.get(part) ?? 0) + share);
    links.push({ item_id: i.id, part, share });
  }
  for (const [part, total] of sum) if (total > 100.001) return { error: t("feedStock.errOver", { part: t(`feed.${part}`) }) };
  const auto = formData.get("auto") === "on";
  if (auto && links.length === 0) return { error: t("feedStock.errNone") };
  const { error } = await supabase.from("cattle_feed_stock").upsert({ farm_id: farm.id, links: feedLinks(links), auto });
  if (error) return { error: dbError(t, error) };
  revalidatePath("/dashboard", "layout");
  return { success: t(auto ? "feedStock.savedAuto" : "feedStock.saved") };
}

/** Takes today's feed off the stock because someone pressed the button. */
export async function takeFeedToday(): Promise<ActionState> {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const { totals } = await loadFeedPlans(ctx);
  const { uses } = await loadFeedStock(ctx.supabase, ctx.farm.id, totals);
  const r = await takeFeed(ctx.supabase, ctx.farm.id, today(), uses, "cattle_feed");
  if (typeof r === "object") return { error: dbError(t, r.error) };
  if (r === "already") return { error: t("feedStock.already") };
  if (r === "nothing") return { error: t("feedStock.nothing") };
  revalidatePath("/dashboard", "layout");
  return { success: t("feedStock.taken") };
}
