"use client";

import { useEffect, useRef, useState } from "react";
import { addMonths } from "@/lib/bill";
import type { Range } from "@/lib/report-sums";
import { DateInput } from "./date-input";
import { useI18n } from "./i18n-provider";
import { Badge, buttonClass, Field, Select } from "./ui";

export type ReportCard = { kind: string; icon?: string; title: string; line: string; description: string; /** Dates it uses: a range, one day, a month, a year, or none (as of today). */ uses: "range" | "day" | "month" | "year" | "none"; isNew: boolean };
export type ReportGroup = { key: string; icon: string; title: string; reports: ReportCard[] };
const PRESETS = ["last30", "today", "thisMonth", "lastMonth", "thisYear"] as const;
type Presets = Record<(typeof PRESETS)[number] | "yesterday", Range>;

const chip = (on: boolean) => `min-h-10 rounded-lg border px-3 py-1.5 text-sm font-medium ${on ? "border-emerald-700 bg-emerald-700 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}`;

/** The dates of one report: a few buttons, and any other date behind the last one. Sends day, month, year or from/to. */
function Dates({ uses, presets, today, disabled }: { uses: ReportCard["uses"]; presets: Presets; today: string; disabled: boolean }) {
  const { t, f } = useI18n();
  const month = today.slice(0, 7);
  const thisYear = Number(today.slice(0, 4));
  const choices: { key: string; label: string; send: Record<string, string> }[] =
    uses === "day"
      ? (["today", "yesterday"] as const).map((p) => ({ key: p, label: t(`reports.preset.${p}`), send: { day: presets[p].from } }))
      : uses === "month"
        ? [month, addMonths(month, -1)].map((m, i) => ({ key: m, label: t(i ? "reports.preset.lastMonth" : "reports.preset.thisMonth"), send: { month: m } }))
        : uses === "year"
          ? Array.from({ length: 5 }, (_, i) => String(thisYear - i)).map((y) => ({ key: y, label: t("reports.yearName", { year: Number(y) }), send: { year: y } }))
          : PRESETS.map((p) => ({ key: p, label: t(`reports.preset.${p}`), send: { from: presets[p].from, to: presets[p].to } }));
  const [picked, setPicked] = useState(choices[0].key);
  if (uses === "none") return <p className="text-sm text-stone-600">{t("reports.asOfToday")}</p>;

  const other = uses === "day" ? t("reports.otherDay") : uses === "month" ? t("reports.otherMonth") : uses === "range" ? t("reports.otherDates") : null;
  const chosen = choices.find((c) => c.key === picked);
  const { from, to, day, month: m } = chosen?.send ?? {};
  // What the button stands for, in dates.
  const shown = day ? f.date(day) : m ? f.month(m) : from ? (from === to ? f.date(from) : `${f.date(from)} – ${f.date(to)}`) : null;
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium text-stone-700">{t("reports.whichDates")}</p>
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button key={c.key} type="button" disabled={disabled} aria-pressed={picked === c.key} onClick={() => setPicked(c.key)} data-testid={`pick-${c.key}`} className={chip(picked === c.key)}>
            {c.label}
          </button>
        ))}
        {other && (
          <button type="button" disabled={disabled} aria-pressed={picked === "other"} onClick={() => setPicked("other")} data-testid="pick-other" className={chip(picked === "other")}>
            {other}
          </button>
        )}
      </div>
      {chosen && Object.entries(chosen.send).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {shown && <p className="text-sm text-stone-600" data-testid="dates-shown">{shown}</p>}
      {picked === "other" && uses === "day" && <DateInput name="day" defaultValue={today} max={today} required data-testid="report-day" className="max-w-52" />}
      {picked === "other" && uses === "month" && (
        <Select name="month" aria-label={t("reports.otherMonth")} data-testid="report-month" className="max-w-52" options={Array.from({ length: 58 }, (_, i) => addMonths(month, -2 - i)).map((x) => ({ value: x, label: f.month(x) }))} />
      )}
      {picked === "other" && uses === "range" && (
        <div className="grid max-w-md gap-3 min-[430px]:grid-cols-2">
          <Field label={t("reports.from")}>
            <DateInput name="from" defaultValue={presets.last30.from} max={today} required data-testid="report-from" />
          </Field>
          <Field label={t("reports.to")}>
            <DateInput name="to" defaultValue={today} max={today} required data-testid="report-to" />
          </Field>
        </div>
      )}
    </div>
  );
}

/** Every report as one line in its group; a tap opens its dates and the PDF and Excel buttons. */
export function ReportList({ groups, top, presets, today, canDownload }: { groups: ReportGroup[]; /** The ones used most, by kind. */ top: { kind: string; icon: string; title: string }[]; presets: Presets; today: string; canDownload: boolean }) {
  const { t } = useI18n();
  const [group, setGroup] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const jump = useRef(false);
  const lock = canDownload ? "" : "🔒 ";

  // Opened from the shortcuts on top: bring it into view.
  useEffect(() => {
    if (!jump.current || !open) return;
    jump.current = false;
    document.getElementById(`report-${open}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [open]);

  const TICKS: Record<string, { name: string; label: string; on: boolean; testId: string }> = {
    daysheet: { name: "session", label: t("reports.withSession"), on: true, testId: "show-session" },
    milkbook: { name: "split", label: t("reports.splitSales"), on: true, testId: "split-sales" },
    milk: { name: "fat", label: t("reports.withFat"), on: false, testId: "with-fat" },
  };

  const row = (r: ReportCard) => {
    const on = open === r.kind;
    const tick = TICKS[r.kind];
    return (
      <li key={r.kind} id={`report-${r.kind}`} className="scroll-mt-20">
        <button
          type="button"
          aria-expanded={on}
          aria-controls={`panel-${r.kind}`}
          onClick={() => setOpen(on ? null : r.kind)}
          data-testid={`open-${r.kind}`}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-stone-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600"
        >
          <span className="min-w-0">
            <span className="block font-medium text-stone-900">
              {r.title} {r.isNew && <Badge tone="green">{t("changelog.type.new")}</Badge>}
            </span>
            <span className="block text-sm text-stone-500">{r.line}</span>
          </span>
          <span aria-hidden className={`shrink-0 text-xl text-stone-400 transition-transform ${on ? "rotate-90" : ""}`}>›</span>
        </button>
        {on && (
          <form id={`panel-${r.kind}`} action="/dashboard/reports/export" method="get" data-download className="grid gap-4 border-t border-stone-100 bg-stone-50 px-4 py-4">
            <input type="hidden" name="kind" value={r.kind} />
            <p className="text-sm text-stone-600">{r.description}</p>
            <Dates uses={r.uses} presets={presets} today={today} disabled={!canDownload} />
            {tick && (
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" name={tick.name} value="1" defaultChecked={tick.on} disabled={!canDownload} data-testid={tick.testId} className="size-5 accent-emerald-700" />
                {tick.label}
              </label>
            )}
            <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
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
        )}
      </li>
    );
  };

  const shown = groups.map((g, order) => ({ ...g, order })).filter((g) => !group || g.key === group);
  const column = (list: typeof shown) => (
    // On phones both columns melt into one list, kept in order by `order`.
    <div className="contents lg:flex lg:flex-1 lg:flex-col lg:gap-4">
      {list.map((g) => (
        <section key={g.key} style={{ order: g.order }} className="min-w-0 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm" data-testid={`group-${g.key}`}>
          <h2 className="border-b border-stone-200 px-4 py-3 text-lg font-bold text-stone-900">
            <span aria-hidden className="mr-2">{g.icon}</span>
            {g.title}
          </h2>
          <ul className="divide-y divide-stone-100">{g.reports.map(row)}</ul>
        </section>
      ))}
    </div>
  );

  return (
    <>
      <h2 className="mb-2 text-sm font-semibold text-stone-600">{t("reports.often")}</h2>
      <div className="mb-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {top.map((r) => (
          <button
            key={r.kind}
            type="button"
            onClick={() => {
              setGroup(null);
              jump.current = open !== r.kind;
              setOpen(r.kind);
              if (open === r.kind) document.getElementById(`report-${r.kind}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
            }}
            data-testid={`top-${r.kind}`}
            className="flex min-h-16 items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-left font-semibold leading-tight text-emerald-800 hover:bg-emerald-100"
          >
            <span aria-hidden className="text-2xl">{r.icon}</span>
            {r.title}
          </button>
        ))}
      </div>

      <div role="group" aria-label={t("reports.whichGroup")} className="mb-4 flex flex-wrap gap-2">
        {[{ key: null, title: t("reports.allGroups") }, ...groups].map((g) => (
          <button key={g.key ?? "all"} type="button" aria-pressed={group === g.key} onClick={() => setGroup(g.key)} data-testid={`show-${g.key ?? "all"}`} className={chip(group === g.key)}>
            {g.title}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {column(shown.filter((_, i) => i % 2 === 0))}
        {shown.length > 1 && column(shown.filter((_, i) => i % 2 === 1))}
      </div>
    </>
  );
}
