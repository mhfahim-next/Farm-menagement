"use client";

import { useState } from "react";
import { DateInput } from "./date-input";
import { useI18n } from "./i18n-provider";
import { Badge, buttonClass, Card, Field, Select } from "./ui";
import type { Range } from "@/lib/report-sums";

export type ReportCard = { kind: string; title: string; description: string; /** Dates it uses: a range, a month, a year, or none (as of today). */ uses: "range" | "month" | "year" | "none"; isNew: boolean };
export type ReportGroup = { key: string; title: string; reports: ReportCard[] };
const PRESETS = ["today", "yesterday", "last30", "thisMonth", "lastMonth", "thisYear"] as const;

/** Every report in its group; the dates are chosen once, at the top, for all of them. */
export function ReportList({ groups, presets, today, canDownload }: { groups: ReportGroup[]; presets: Record<(typeof PRESETS)[number], Range>; today: string; canDownload: boolean }) {
  const { t, f } = useI18n();
  const [range, setRange] = useState<Range>(presets.last30);
  const last = range.to && range.to <= today ? range.to : today;
  const month = last.slice(0, 7);
  const thisYear = Number(today.slice(0, 4));
  const year = Number(last.slice(0, 4));
  const years = [...new Set([year, ...Array.from({ length: 5 }, (_, i) => thisYear - i)])].sort((a, b) => b - a);
  const same = (r: Range) => r.from === range.from && r.to === range.to;
  const lock = canDownload ? "⬇ " : "🔒 ";

  return (
    <>
      <Card className="mb-6" title={t("reports.dates")} description={t("reports.datesHint")}>
        <div className="mb-4 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={same(presets[p])}
              onClick={() => setRange(presets[p])}
              data-testid={`preset-${p}`}
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${same(presets[p]) ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 text-stone-700 hover:bg-stone-50"}`}
            >
              {t(`reports.preset.${p}`)}
            </button>
          ))}
        </div>
        <div className="grid max-w-md gap-3 min-[430px]:grid-cols-2">
          <Field label={t("reports.from")}>
            <DateInput value={range.from} max={today} onChange={(from) => setRange((r) => ({ ...r, from }))} data-testid="report-from" />
          </Field>
          <Field label={t("reports.to")}>
            <DateInput value={range.to} max={today} onChange={(to) => setRange((r) => ({ ...r, to }))} data-testid="report-to" />
          </Field>
        </div>
      </Card>

      <nav className="mb-6 flex flex-wrap gap-2 text-sm" aria-label={t("reports.title")}>
        {groups.map((g) => (
          <a key={g.key} href={`#reports-${g.key}`} className="rounded-full border border-stone-300 px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-50">
            {g.title}
          </a>
        ))}
      </nav>

      {groups.map((g) => (
        <section key={g.key} id={`reports-${g.key}`} className="mb-8 scroll-mt-20">
          <h2 className="mb-3 text-lg font-bold text-stone-900">{g.title}</h2>
          <div className="grid gap-5 md:grid-cols-2">
            {g.reports.map((r) => (
              <Card key={r.kind} title={r.isNew ? <>{r.title} <Badge tone="green">{t("changelog.type.new")}</Badge></> : r.title} description={r.description} className={canDownload ? "" : "opacity-60"}>
                <form action="/dashboard/reports/export" method="get" data-download className="grid gap-3">
                  <input type="hidden" name="kind" value={r.kind} />
                  {r.uses === "range" && range.from && <input type="hidden" name="from" value={range.from} />}
                  {r.uses === "range" && range.to && <input type="hidden" name="to" value={range.to} />}
                  {r.uses === "month" && <input type="hidden" name="month" value={month} />}
                  {r.uses === "year" ? (
                    // Its own year; choosing other dates above moves it along.
                    <Select key={year} name="year" defaultValue={String(year)} disabled={!canDownload} aria-label={t("reports.whichYear")} data-testid="report-year" options={years.map((y) => ({ value: String(y), label: t("reports.yearName", { year: y }) }))} />
                  ) : (
                  <p className="text-sm font-medium text-stone-600" data-testid={`dates-${r.kind}`}>
                    {r.uses === "none" ? t("reports.asOfToday") : r.uses === "month" ? f.month(month) : range.from && range.to ? (range.from === range.to ? f.date(range.from) : `${f.date(range.from)} – ${f.date(range.to)}`) : ""}
                  </p>
                  )}
                  {r.kind === "milkbook" && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="split" value="1" defaultChecked disabled={!canDownload} data-testid="split-sales" className="size-4 accent-emerald-700" />
                      {t("reports.splitSales")}
                    </label>
                  )}
                  {r.kind === "milk" && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="fat" value="1" disabled={!canDownload} className="size-4 accent-emerald-700" />
                      {t("reports.withFat")}
                    </label>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" formAction="/dashboard/reports/print" data-page disabled={!canDownload} data-testid={`pdf-${r.kind}`} className={buttonClass("primary")}>
                      {lock}
                      {t("reports.pdf")}
                    </button>
                    <button type="submit" disabled={!canDownload} data-testid={`export-${r.kind}`} className={buttonClass("secondary")}>
                      {lock}
                      {t("reports.download")}
                    </button>
                  </div>
                </form>
              </Card>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
