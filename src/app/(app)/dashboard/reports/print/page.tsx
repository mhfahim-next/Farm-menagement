import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AutoPrint } from "@/components/auto-print";
import Link from "@/components/local-link";
import { PrintButton } from "@/components/print-button";
import { requireRole, STAFF } from "@/lib/auth";
import type { Cell } from "@/lib/csv";
import { sameDate } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { getPlanContext } from "@/lib/plans";
import { mayRead } from "@/lib/summary-reports";
import { KINDS, reportTable, type Kind } from "@/lib/report-data";

/** A PDF longer than this is slow to make on a phone; the Excel file has every row. */
const MAX_ROWS = 3000;

const TONES = { blue: "bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200 print:dark:bg-sky-50 print:dark:text-sky-900", green: "bg-emerald-50 text-emerald-800", amber: "bg-amber-50 text-amber-800", violet: "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200 print:dark:bg-violet-50 print:dark:text-violet-800" };

const isDate = (v: Cell): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("reports.meta"), robots: { index: false, follow: false } };
}

/** One report laid out for paper: the browser prints it or saves it as a PDF. */
export default async function ReportPrintPage({ searchParams }: PageProps<"/dashboard/reports/print">) {
  const ctx = await requireRole(STAFF);
  const { farm } = ctx;
  const { t, f } = await getI18n();
  const { plan } = await getPlanContext();
  if (!plan?.can_export) redirect("/dashboard/reports");
  const sp = await searchParams;
  const kind = sp.kind as Kind;
  if (!KINDS.includes(kind) || !mayRead(kind, ctx.role) || /-(day|month)$/.test(kind)) notFound();
  const params = new URLSearchParams(Object.entries(sp).filter((x): x is [string, string] => typeof x[1] === "string"));
  const report = await reportTable(ctx, kind, params);

  // Columns nobody filled in only take room on paper.
  const filled = (i: number) => report.rows.some((r) => r[i] !== null && r[i] !== undefined && r[i] !== "");
  const cols = report.header.map((_, i) => i).filter((i) => report.rows.length === 0 || report.day || filled(i));
  const money = new Set(report.money);
  const numeric = new Set(cols.filter((i) => (report.day && money.has(i)) || report.rows.some((r) => typeof r[i] === "number" || (typeof r[i] === "string" && /^[+−]?[\d০-৯.,]+%$/.test(r[i])))));
  const dates = new Set(cols.filter((i) => report.rows.some((r) => isDate(r[i]))));
  const exact = new Set(report.exact);
  const show = (v: Cell, i: number, fmt?: "money" | "exact" | "number") => {
    if (v === null || v === undefined || v === "") return kind === "milkyear" ? "" : "—"; // its empty cells are months to come
    if (typeof v === "number" && (fmt === "exact" || (!fmt && exact.has(i)))) return f.moneyExact(v, farm.currency);
    if (typeof v === "number" && (fmt === "money" || (!fmt && money.has(i)))) return f.money(v, farm.currency);
    if (money.has(i) && !fmt && !Number.isNaN(Number(v))) return f.money(Number(v), farm.currency);
    if (typeof v === "number") return f.number(v, 3);
    return isDate(v) ? f.date(v) : String(v);
  };
  const { incomeExpense: ie } = report;
  // A summary brings its own few figures; its totals are in the last line of the table.
  const tiles: [string, string][] = report.tiles ?? [
    [t("reports.rowCount"), f.number(report.rows.length)],
    ...(ie ? ([[t("finance.income"), ie.income], [t("finance.expenses"), ie.expense], [t("finance.profit"), ie.income - ie.expense]] as [string, number][]).map(([k, v]): [string, string] => [k, f.money(v, farm.currency)]) : []),
    ...cols.filter((i) => report.totals.has(i)).map((i): [string, string] => [report.header[i], show(report.totals.get(i)!, i)]),
  ];
  // Neighbouring columns under one heading. (There a long column name goes on two lines, not in a wide column.)
  const bands: { label: string | null; span: number }[] = [];
  for (const i of cols) {
    const label = report.bands?.[i] ?? null;
    const last = bands[bands.length - 1];
    if (last && last.label === label) last.span++;
    else bands.push({ label, span: 1 });
  }
  const title = t(`reports.${kind as "sales"}`);
  const rows = report.rows.slice(0, MAX_ROWS);
  const dated = report.byDate;
  const groups = dated ? sameDate(rows, (r) => r[0]) : rows.map((r) => [r]);
  // A month with a summary under it has to fit one sheet.
  const cell = (i: number) => `px-1.5 ${report.footer ? "py-0.5" : "py-1"} align-top ${numeric.has(i) ? "whitespace-nowrap text-right tabular-nums" : dates.has(i) || i === 0 ? "whitespace-nowrap" : "break-words"}`;

  return (
    <>
      <style>{`@page { size: A4 portrait; margin: 12mm 10mm 14mm; @bottom-left { content: "FarmFlows · farmflows.app"; font-size: 8pt; color: #78716c; } @bottom-right { content: counter(page) " / " counter(pages); font-size: 8pt; color: #78716c; } }`}</style>
      <AutoPrint name={report.fileName} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/dashboard/reports" className="text-sm font-medium text-stone-600 underline">
          ← {t("reports.title")}
        </Link>
        <PrintButton label={t("reports.savePdf")} />
      </div>
      <p className="mb-4 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900 print:hidden">{t("reports.pdfHow")}</p>
      {report.rows.length > MAX_ROWS && (
        <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="report-cut">
          {t("reports.pdfCut", { n: f.number(MAX_ROWS), total: f.number(report.rows.length) })}
        </p>
      )}

      <article className="overflow-x-auto rounded-xl border border-stone-200 bg-white p-5 text-stone-900 print:overflow-visible print:rounded-none print:border-0 print:p-0 print:pr-px" data-testid="report-paper">
        <header className="flex items-start justify-between gap-4 border-b-2 border-emerald-700 pb-3">
          <div className="min-w-0">
            <p className="text-xl font-bold">{farm.name}</p>
            <h1 className="font-semibold text-emerald-700">{title}</h1>
            <p className="text-sm text-stone-600">
              {report.from && report.to && `${report.day ? `${f.weekday(report.to)}, ` : report.from === report.to ? "" : `${f.date(report.from)} – `}${f.date(report.to)} · `}
              {t("print.generated", { date: f.date(today()) })}
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG */}
          <img src="/brand/icon.svg" alt="FarmFlows" width={40} height={40} />
        </header>
        {report.day && (
          <>
            <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-3 print:grid-cols-3" data-testid="day-figures">
              {report.day.figures.map(({ tone, figure: [label, shown] }) => (
                <div key={label} className={`rounded-lg px-3 py-2.5 [print-color-adjust:exact] ${TONES[tone]}`}>
                  <p className="text-xs font-medium">{label}</p>
                  <p className="text-xl font-bold tabular-nums">{shown}</p>
                </div>
              ))}
            </div>
            <h2 className="mb-1.5 font-bold">{report.day.heading}</h2>
          </>
        )}
        {!report.day && <div className={tiles.length ? "my-4 flex flex-wrap gap-2" : "h-3"}>
          {rows.length > 0 && tiles.map(([k, v], i) => (
            <div key={i} className="min-w-28 flex-1 rounded-lg border border-stone-200 px-3 py-2">
              <p className="text-xs text-stone-500">{k}</p>
              <p className="text-lg font-bold tabular-nums">{v}</p>
            </div>
          ))}
        </div>}
        {rows.length === 0 ? (
          <p className="py-6 text-center text-stone-500">{report.day?.empty ?? t("reports.empty")}</p>
        ) : (
          <table className={`w-full text-left ${cols.length > (kind === "milkyear" ? 9 : 8) ? "text-[10px]" : "text-xs"}`}>
            <thead>
              {report.bands && (
                <tr className="bg-emerald-50 text-emerald-800 [print-color-adjust:exact]">
                  {bands.map((b, n) => (
                    <th key={n} colSpan={b.span} className={`px-1.5 pt-1.5 text-center font-semibold ${b.label ? "border-l border-emerald-200" : ""}`}>
                      {b.label}
                    </th>
                  ))}
                </tr>
              )}
              <tr className="bg-emerald-50 text-emerald-800 [print-color-adjust:exact]">
                {cols.map((i) => (
                  <th key={i} className={`px-1.5 py-1.5 font-semibold ${numeric.has(i) ? "text-right" : ""} ${report.bands && report.header[i].length > 12 ? "w-16" : ""}`}>
                    {report.header[i]}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g, n) => (
              <tbody key={n} className="break-inside-avoid">
                {g.map((r, k) => {
                  const look = dated ? undefined : report.looks.get(n);
                  if (look?.as === "head")
                    return (
                      <tr key={k} className="break-inside-avoid break-after-avoid bg-stone-100 [print-color-adjust:exact]">
                        <th colSpan={cols.length} className="px-1.5 py-1.5 text-left font-semibold text-stone-800">{r[0]}</th>
                      </tr>
                    );
                  return (
                  <tr key={k} className={`break-inside-avoid border-b border-stone-200 ${look?.as === "total" ? `font-bold ${kind === "milkyear" ? "border-t-2 border-t-emerald-700 bg-emerald-50 [print-color-adjust:exact]" : ""}` : ""}`}>
                    {/* The date once for all of its lines. */}
                    {dated && k === 0 && (
                      <td rowSpan={g.length} className="whitespace-nowrap border-r border-stone-200 px-1.5 py-1 align-top font-semibold">
                        {show(r[0], 0)}
                      </td>
                    )}
                    {cols.slice(dated ? 1 : 0).map((i) => (
                      <td key={i} className={cell(i)}>
                        {look?.as === "total" && !r[i] && !money.has(i) ? "" : show(r[i], i, look?.fmt)}
                      </td>
                    ))}
                  </tr>
                  );
                })}
              </tbody>
            ))}
            <tbody>
              {cols.some((i) => report.totals.has(i)) && (
                <tr className="border-t-2 border-emerald-700 font-bold" data-testid="report-total">
                  {cols.map((i, n) => (
                    <td key={i} className={cell(i)}>
                      {report.totals.has(i) ? show(report.totals.get(i)!, i) : n === 0 ? t("period.total") : ""}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        )}
        {report.day && (
          <section className="mt-6 break-inside-avoid" data-testid="day-stock">
            <h2 className="mb-1.5 font-bold">{report.day.stock?.title ?? t("mstock.title")}</h2>
            {report.day.stock ? (
              <>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-emerald-50 text-emerald-800 [print-color-adjust:exact]">
                      {report.day.stock.cells.map(([label], i) => (
                        <th key={label} className={`px-1.5 py-1.5 font-semibold ${i ? "text-right" : "text-left"}`}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-stone-200 tabular-nums">
                      {report.day.stock.cells.map(([label, shown], i, all) => (
                        <td key={label} className={`whitespace-nowrap px-1.5 py-1.5 text-sm ${i ? "text-right" : ""} ${i === all.length - 1 ? "font-bold" : ""}`}>{shown}</td>
                      ))}
                    </tr>
                  </tbody>
                </table>
                <p className={`mt-3 flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 [print-color-adjust:exact] ${TONES.green}`} data-testid="day-stock-left">
                  <span className="font-medium">{report.day.stock.left[0]}</span>
                  <span className="text-xl font-bold tabular-nums">{report.day.stock.left[1]}</span>
                </p>
              </>
            ) : (
              <p className="text-sm text-stone-500">{report.day.noStock}</p>
            )}
          </section>
        )}
        {report.footer && (
          <section className="mt-4 break-inside-avoid" data-testid="report-summary">
            <h2 className="mb-1 font-bold text-emerald-700">{report.footer.title}</h2>
            <dl className="gap-x-6 border-t border-stone-300 text-xs sm:columns-3 print:columns-3 print:text-[10px]">
              {report.footer.items.map(([label, shown]) => (
                <div key={label} className="flex break-inside-avoid justify-between gap-3 border-b border-stone-200 py-1 print:py-0.5">
                  <dt className="text-stone-600">{label}</dt>
                  <dd className="whitespace-nowrap font-semibold tabular-nums">{shown}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {report.note && rows.length > 0 && <p className="mt-3 text-xs text-stone-500" data-testid="report-note">{report.note}</p>}
      </article>
    </>
  );
}
