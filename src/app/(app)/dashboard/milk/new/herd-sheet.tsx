"use client";

import { useState } from "react";
import { ActionForm } from "@/components/action-form";
import { AutoLoad } from "@/components/auto-load";
import { useI18n } from "@/components/i18n-provider";
import Link from "@/components/local-link";
import { Field, Input } from "@/components/ui";
import { MILK_MAX_HERD } from "@/lib/cattle";
import { saveHerdMilk } from "../actions";

/** One milking: what is saved for the whole herd, and how much of it is written cow by cow. */
type Milking = { label: string; saved: number | null; cows: number };

/** The whole herd's milk of a day in two numbers, for when there is no time to write it cow by cow. */
export function HerdSheet({ date, today, yesterday, morning, evening, other }: { date: string; today: string; yesterday: string; morning: Milking; evening: Milking; /** Litres of a third milking that day. */ other: number }) {
  const { t, f } = useI18n();
  const [typed, setTyped] = useState({ morning: String(morning.saved ?? ""), evening: String(evening.saved ?? "") });
  const l = (n: number) => t("common.litersShort", { n: f.number(n, 2) });
  const litres = (v: string) => Math.max(0, Number(v) || 0);
  const cows = morning.cows + evening.cows;

  return (
    <ActionForm action={saveHerdMilk} submitLabel={t("common.save")} fullWidthSubmit successHref="/dashboard/milk">
      <div className="flex flex-wrap items-end gap-2">
        {([[today, "reports.preset.today"], [yesterday, "reports.preset.yesterday"]] as const).map(([day, key]) => (
          <Link key={key} href={`/dashboard/milk/new?mode=all&date=${day}`} replace scroll={false} aria-current={day === date ? "date" : undefined} className={`flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium ${day === date ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}`}>
            {t(key)}
          </Link>
        ))}
        <div className="basis-full sm:flex-1 sm:basis-auto">
          <AutoLoad name="record_date" param="date" defaultValue={date} max={today} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {([["morning", "🌅", morning], ["evening", "🌇", evening]] as const).map(([key, icon, m]) => (
          <Field key={key} label={`${icon} ${m.label} (${t("milk.colLitres")})`} hint={m.cows > 0 ? t("milk.herdHasCows", { l: l(m.cows) }) : undefined}>
            <Input
              name={key}
              type="number"
              inputMode="decimal"
              min="0"
              max={MILK_MAX_HERD}
              step="0.01"
              placeholder={f.number(0)}
              value={typed[key]}
              onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
              className="h-16 text-center text-3xl! font-semibold tabular-nums"
            />
          </Field>
        ))}
      </div>
      <p className="-mt-1 text-sm text-stone-600">{t("milk.herdHint")}</p>

      <div className="rounded-lg bg-emerald-50 px-4 py-3 text-emerald-800" aria-live="polite" data-testid="herd-total">
        <p className="text-sm">{t("milk.herdDay")}</p>
        <p className="text-2xl font-semibold tabular-nums">{l(Math.round((litres(typed.morning) + litres(typed.evening) + other) * 100) / 100)}</p>
        {other > 0 && <p className="text-sm">{t("milk.herdOther", { l: l(other) })}</p>}
      </div>
      {cows === 0 && <p className="text-xs text-stone-500">{t("milk.herdNoCow")}</p>}
    </ActionForm>
  );
}
