"use client";

import { useState } from "react";
import { addFeedDay } from "@/app/(app)/dashboard/inventory/actions";
import { dayToCopy, priceOn, type FeedDays, type Price } from "@/lib/feed-day";
import type { ItemUnit } from "@/lib/trade";
import { ActionForm } from "./action-form";
import { DateInput } from "./date-input";
import { useI18n } from "./i18n-provider";
import { Field, Input, Select } from "./ui";

export type FeedItem = { id: string; name: string; unit: ItemUnit; on_hand: number; /** What was paid for a unit, the oldest first. */ prices: Price[] };

const chip = (on: boolean) => `min-h-11 rounded-lg border px-4 text-sm font-medium ${on ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}`;

/** Every feed on one page: type only how much of each was given, and save once. */
export function FeedDayForm({ items, days, modules, currency, today, yesterday, autoOn }: { items: FeedItem[]; /** What was used lately, by day and item. */ days: FeedDays; modules: { value: string; label: string }[]; currency: string; today: string; yesterday: string; /** Feed is also taken off by itself every morning. */ autoOn: boolean }) {
  const { t } = useI18n();
  return (
    <ActionForm action={addFeedDay} successHref="/dashboard/inventory" submitLabel={t("feedDay.save")} fullWidthSubmit className="grid gap-4">
      <Fields items={items} days={days} modules={modules} currency={currency} today={today} yesterday={yesterday} autoOn={autoOn} />
    </ActionForm>
  );
}

function Fields({ items, days, modules, currency, today, yesterday, autoOn }: Parameters<typeof FeedDayForm>[0]) {
  const { t, f } = useI18n();
  const [picked, setPicked] = useState<"today" | "yesterday" | "other">("today");
  const [other, setOther] = useState(today);
  const [typed, setTyped] = useState<Record<string, string>>({});

  const day = picked === "today" ? today : picked === "yesterday" ? yesterday : other;
  const copy = dayToCopy(days, day);
  const already = days[day] ?? {};
  const unit = (i: FeedItem) => t(`stock.unit.${i.unit}`);
  const amount = (n: number, i: FeedItem) => `${f.number(n, 2)} ${unit(i)}`;
  const given = items.map((i) => ({ i, n: Number(typed[i.id] || 0) })).filter((x) => x.n > 0);
  const worth = given.reduce((s, x) => s + x.n * (priceOn(x.i.prices, day) ?? 0), 0);
  const unpriced = given.filter((x) => x.i.prices.length === 0).length;
  const wrote = items.filter((i) => already[i.id]).map((i) => `${i.name} ${amount(already[i.id], i)}`);

  return (
    <>
      <div role="group" aria-label={t("common.date")} className="flex flex-wrap gap-2">
        {(["today", "yesterday", "other"] as const).map((x) => (
          <button key={x} type="button" aria-pressed={picked === x} onClick={() => setPicked(x)} data-testid={`day-${x}`} className={chip(picked === x)}>
            {t(x === "other" ? "reports.otherDay" : `reports.preset.${x}`)}
          </button>
        ))}
      </div>
      {picked === "other" && <DateInput value={other} onChange={setOther} max={today} required className="max-w-52" data-testid="feed-day" />}
      <input type="hidden" name="move_date" value={day} />

      {autoOn && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("feedDay.autoOn")}</p>}
      {wrote.length > 0 && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="already">
          {t("feedDay.already", { list: wrote.join(", ") })}
        </p>
      )}
      {copy && (
        <button
          type="button"
          data-testid="copy-day"
          onClick={() => setTyped(Object.fromEntries(items.filter((i) => days[copy][i.id]).map((i) => [i.id, String(days[copy][i.id])])))}
          className="min-h-12 rounded-lg border border-emerald-300 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          ⧉ {copy === yesterday && day === today ? t("feedDay.likeYesterday") : t("feedDay.likeDay", { date: f.date(copy) })}
        </button>
      )}

      <ul className="divide-y divide-stone-200 border-y border-stone-200">
        {items.map((i) => {
          const n = Number(typed[i.id] || 0);
          const over = n > i.on_hand;
          return (
            <li key={i.id} className="py-3">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={`q-${i.id}`} className="min-w-0 flex-1 font-medium text-stone-900 [overflow-wrap:anywhere]">{i.name}</label>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="w-24">
                    <Input
                      id={`q-${i.id}`}
                      name={`q_${i.id}`}
                      type="number"
                      min="0"
                      step="0.001"
                      inputMode="decimal"
                      placeholder={f.number(0)}
                      aria-describedby={`h-${i.id}`}
                      aria-invalid={over}
                      value={typed[i.id] ?? ""}
                      onChange={(e) => setTyped({ ...typed, [i.id]: e.target.value })}
                      className={`text-right text-lg font-semibold sm:text-lg ${over ? "border-red-600" : ""}`}
                    />
                  </span>
                  <span className="w-12 text-sm text-stone-600">{unit(i)}</span>
                </span>
              </div>
              <p id={`h-${i.id}`} className={`mt-1 text-xs ${over ? "font-medium text-red-700" : "text-stone-500"}`}>
                {over
                  ? t("feedDay.only", { n: amount(Math.max(0, i.on_hand), i) })
                  : n > 0
                    ? t("feedDay.willLeave", { n: f.number(i.on_hand, 2), left: amount(i.on_hand - n, i) })
                    : `${t("feedDay.have", { n: amount(i.on_hand, i) })}${copy && days[copy][i.id] ? ` · ${t(copy === yesterday && day === today ? "feedDay.gaveYesterday" : "feedDay.gaveLast", { n: amount(days[copy][i.id], i) })}` : ""}`}
              </p>
            </li>
          );
        })}
      </ul>

      <details className="rounded-lg border border-stone-200 px-3">
        <summary className="cursor-pointer py-3 text-sm font-medium text-emerald-700">{t("feedDay.more")}</summary>
        <div className="grid gap-4 pb-4">
          {modules.length > 1 && (
            <Field label={t("stock.usedFor")}>
              <Select name="module" options={[{ value: "", label: t("feedDay.asItem") }, ...modules]} />
            </Field>
          )}
          <Field label={t("common.notes")}>
            <Input name="notes" maxLength={500} />
          </Field>
        </div>
      </details>

      <div className="flex items-center justify-between gap-3 rounded-lg bg-stone-50 px-3 py-3 text-sm" aria-live="polite" data-testid="feed-sum">
        <span>
          {given.length ? t("feedDay.count", { n: f.number(given.length) }) : t("feedDay.nothing")}
          {unpriced > 0 && <span className="block text-xs text-amber-800">{t("feedDay.unpriced", { n: f.number(unpriced) })}</span>}
        </span>
        {worth > 0 && <span className="text-right font-semibold tabular-nums">{t("feedDay.worth", { amount: f.money(worth, currency) })}</span>}
      </div>
    </>
  );
}
