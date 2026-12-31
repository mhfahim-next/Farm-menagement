import "server-only";
import Link from "@/components/local-link";
import { PeriodPicker } from "@/components/period-picker";
import { PrintButton } from "@/components/print-button";
import { buttonClass } from "@/components/ui";
import { STAFF } from "@/lib/auth";
import type { Period } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { getPlanContext } from "@/lib/plans";

const step = "grid size-10 place-items-center rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50";

/**
 * Daily / monthly switch, the day or month with arrows, print and download.
 * On paper it is replaced by the farm's name, the title and the date.
 */
export async function PeriodBar({ path, period, extra = {}, kind, monthOnly = false, print = true, role, farmName, title }: { path: string; period: Period; extra?: Record<string, string>; /** What the download holds; leave out for a page without one. */
  kind?: "sales" | "finance" | "cashbook"; /** No daily view. */ monthOnly?: boolean; print?: boolean; role: string; farmName: string; title: string }) {
  const { t, f } = await getI18n();
  const { plan } = await getPlanContext();
  const now = today();
  const { mode, value } = period;
  const more = Object.entries(extra).map(([k, v]) => `${k}=${encodeURIComponent(v)}&`).join("");
  const href = (m: "day" | "month", v: string) => `${path}?${more}${m}=${v}`;
  // Switching keeps the place: a month opens on its last day (or today), a day opens its month.
  const day = mode === "day" ? value : period.to < now ? period.to : now;
  const month = mode === "month" ? value : value.slice(0, 7);
  const shown = mode === "day" ? `${f.weekday(value)}, ${f.date(value)}` : f.month(value);
  const tab = (m: "day" | "month", v: string) => (
    <Link href={href(m, v)} aria-current={mode === m ? "page" : undefined} data-testid={`period-${m}`} className={`rounded-md px-4 py-1.5 font-medium ${mode === m ? "bg-emerald-700 text-white" : "text-stone-600 hover:bg-stone-100"}`}>
      {t(m === "day" ? "period.daily" : "period.monthly")}
    </Link>
  );

  return (
    <>
      <div className="mb-4 hidden border-b border-stone-300 pb-3 print:block">
        <p className="text-lg font-bold text-stone-900">{farmName}</p>
        <p className="text-stone-700">
          {title} · {shown}
        </p>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        {!monthOnly && (
          <div className="inline-flex rounded-lg border border-stone-300 p-0.5 text-sm">
            {tab("day", day)}
            {tab("month", month)}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 max-sm:order-last max-sm:w-full">
          <Link href={href(mode, period.prev)} aria-label={t(mode === "day" ? "period.prevDay" : "period.prevMonth")} className={step} data-testid="period-prev">
            ‹
          </Link>
          <PeriodPicker mode={mode} value={value} max={mode === "day" ? now : now.slice(0, 7)} base={`${path}?${more}${mode}=`} label={t("sales.month")} />
          {period.next ? (
            <Link href={href(mode, period.next)} aria-label={t(mode === "day" ? "period.nextDay" : "period.nextMonth")} className={step} data-testid="period-next">
              ›
            </Link>
          ) : (
            <span aria-hidden className={`${step} opacity-40`}>
              ›
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {print && <PrintButton label={t("period.print")} compact />}
          {!kind ? null : !plan?.can_export ? (
            <Link href="/dashboard/plan" className={buttonClass("secondary")} title={t("reports.lockedTitle")} data-testid="period-locked">
              🔒 <span className="max-sm:sr-only">{t("period.download")}</span>
            </Link>
          ) : (
            (STAFF as readonly string[]).includes(role) && (
              <a href={`/dashboard/reports/export?kind=${kind}-${mode}&${more}${mode}=${value}`} download className={buttonClass("secondary")} data-testid="period-download">
                ⬇ <span className="max-sm:sr-only">{t("period.download")}</span>
              </a>
            )
          )}
        </div>
      </div>
      <p className="mb-3 font-semibold text-stone-800 print:hidden" data-testid="period-shown">
        {shown}
        {value === now && ` · ${t("period.today")}`}
      </p>
    </>
  );
}
