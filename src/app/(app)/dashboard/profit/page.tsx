import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { PeriodBar } from "@/components/period-bar";
import { requireRole, READERS } from "@/lib/auth";
import { addMonths, monthBounds } from "@/lib/bill";
import { costFrom, daySummary, periodOf } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { keepsAnimals } from "@/lib/modules";
import { profitTitleKey } from "@/lib/finance";
import { monthResults, type MonthSummary, type SectionResult } from "@/lib/profit";

export async function generateMetadata(): Promise<Metadata> {
  const [{ t }, { farm }] = await Promise.all([getI18n(), requireRole(READERS)]);
  return { title: t(profitTitleKey(farm)) };
}

export default async function ProfitPage({ searchParams }: PageProps<"/dashboard/profit">) {
  const { supabase, farm, role } = await requireRole(READERS);
  const { t, f } = await getI18n();
  const period = periodOf(await searchParams, today());
  const daily = period.mode === "day";
  const month = period.value.slice(0, 7);
  // This month and the five before it, for the trend table.
  const from = `${addMonths(month, -5)}-01`;
  const to = monthBounds(month)!.to;

  // Fattening, goats and broilers show their profit per animal / per batch on their own pages.
  const hasOther = Boolean(farm.has_fattening || farm.has_goat || farm.has_broiler);
  const summary = async (p_from: string, p_to: string) => {
    const { data, error } = await supabase.rpc("farm_monthly_summary", { p_farm: farm.id, p_from, p_to });
    if (error) throw new Error(error.message);
    return (data ?? []) as MonthSummary[];
  };
  const [months, [day], last30] = await Promise.all([
    summary(from, to),
    daily ? summary(period.value, period.value) : Promise.resolve([] as MonthSummary[]),
    daily ? summary(costFrom(period.value), period.value) : Promise.resolve([] as MonthSummary[]),
  ]);
  const current = daily ? day && daySummary(day, last30) : months.find((r) => r.month.startsWith(month));
  const res = current ? monthResults(current, farm.has_dairy, farm.has_layer, hasOther) : null;
  const spent = day ? monthResults(day, farm.has_dairy, farm.has_layer, hasOther) : null;
  const paidOut = spent ? (farm.has_dairy ? spent.dairy.cost : 0) + (farm.has_layer ? spent.layer.cost : 0) : 0;

  const money = (n: number) => f.money(n, farm.currency);
  // Per-litre / per-egg figures need paisa; the money formatter rounds to whole taka.
  const money2 = (n: number | null) => (n === null ? "—" : f.moneyExact(n, farm.currency));
  const pct = (n: number | null) => (n === null ? "—" : `${f.number(n * 100, 0)}%`);

  const section = (kind: "dairy" | "layer", r: SectionResult) => {
    const unit = kind === "dairy" ? t("profit.perLitre") : t("profit.perEgg");
    const good = r.profitPerUnit !== null && r.profitPerUnit >= 0;
    return (
      <Card
        title={kind === "dairy" ? t("profit.dairyTitle") : t("profit.layerTitle")}
        description={kind === "dairy" ? t(daily ? "profit.dairyDay" : "profit.dairyDesc", { n: f.number(r.produced, 1) }) : t(daily ? "profit.layerDay" : "profit.layerDesc", { n: f.number(r.produced) })}
      >
        {r.produced <= 0 ? (
          <EmptyState title={kind === "dairy" ? t(daily ? "profit.noMilkDay" : "profit.noMilk") : t(daily ? "profit.noEggsDay" : "profit.noEggs")} />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 text-center sm:gap-3">
              <div className="min-w-0 rounded-xl bg-red-50 p-2 sm:p-3">
                <p className="text-xs font-medium text-red-800">{t("profit.cost")} {unit}</p>
                <p className="mt-1 text-base leading-tight font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-red-700">{money2(r.costPerUnit)}</p>
              </div>
              <div className="min-w-0 rounded-xl bg-sky-50 p-2 sm:p-3">
                <p className="text-xs font-medium text-sky-800">{t("profit.income")} {unit}</p>
                <p className="mt-1 text-base leading-tight font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl text-sky-700">{money2(r.incomePerUnit)}</p>
              </div>
              <div className={`min-w-0 rounded-xl p-2 sm:p-3 ${good ? "bg-emerald-50" : "bg-amber-50"}`}>
                <p className={`text-xs font-medium ${good ? "text-emerald-800" : "text-amber-800"}`}>{t("profit.profit")} {unit}</p>
                <p className={`mt-1 text-base leading-tight font-bold tabular-nums [overflow-wrap:anywhere] sm:text-2xl ${good ? "text-emerald-700" : "text-amber-700"}`}>{money2(r.profitPerUnit)}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-stone-500">{t("profit.totalCost")}</dt>
              <dd className="text-right tabular-nums">{money(r.cost)}</dd>
              <dt className="text-stone-500">{t("profit.totalIncome")}</dt>
              <dd className="text-right tabular-nums">{money(r.income)}</dd>
              <dt className="font-medium text-stone-800">{t("profit.totalProfit")}</dt>
              <dd className={`text-right font-semibold tabular-nums ${r.profit >= 0 ? "text-emerald-700" : "text-red-700"}`}>{money(r.profit)}</dd>
              <dt className="text-stone-500">{t("profit.avgPrice")}</dt>
              <dd className="text-right tabular-nums">{r.avgSalePrice === null ? t("profit.noSales") : `${money2(r.avgSalePrice)} ${unit}`}</dd>
              <dt className="text-stone-500">{t("profit.feedShare")}</dt>
              <dd className="text-right tabular-nums">{pct(r.feedShare)}</dd>
              {r.sharedCost > 0 && (
                <>
                  <dt className="text-stone-500">{t("profit.sharedIncluded")}</dt>
                  <dd className="text-right tabular-nums">{money(r.sharedCost)}</dd>
                </>
              )}
              {kind === "layer" && res?.feedPerEgg != null && (
                <>
                  <dt className="text-stone-500">{t("profit.feedPerEgg")}</dt>
                  <dd className="text-right tabular-nums">{t("profit.grams", { n: f.number(res.feedPerEgg * 1000, 0) })}</dd>
                </>
              )}
            </dl>
            {kind === "layer" && r.costPerUnit !== null && (
              <p className="mt-3 text-xs text-stone-500">
                {t("profit.perHali", { cost: money2(r.costPerUnit * 4), income: money2(r.incomePerUnit === null ? null : r.incomePerUnit * 4) })}
              </p>
            )}
          </>
        )}
      </Card>
    );
  };

  return (
    <>
      <div className="print:hidden">
      <PageHeader
        title={t(profitTitleKey(farm))}
        description={t("profit.desc")}
        action={
          keepsAnimals(farm) && farm.show_animal_profit !== false ? (
            <ButtonLink href="/dashboard/profit/animals" variant="secondary" data-testid="animal-profit-link">
              🐄 {t("aprofit.title")}
            </ButtonLink>
          ) : undefined
        }
      />
      </div>
      <PeriodBar path="/dashboard/profit" period={period} role={role} farmName={farm.name} title={t(profitTitleKey(farm))} />

      {res && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3 print:grid-cols-3">
          <StatCard label={t("finance.income")} value={money((farm.has_dairy ? res.dairy.income : 0) + (farm.has_layer ? res.layer.income : 0))} tone="good" />
          <StatCard label={t(daily ? "profit.dayCost" : "finance.expenses")} value={money((farm.has_dairy ? res.dairy.cost : 0) + (farm.has_layer ? res.layer.cost : 0))} tone="bad" />
          <StatCard
            label={t("finance.profit")}
            value={money((farm.has_dairy ? res.dairy.profit : 0) + (farm.has_layer ? res.layer.profit : 0))}
            tone={(farm.has_dairy ? res.dairy.profit : 0) + (farm.has_layer ? res.layer.profit : 0) >= 0 ? "good" : "bad"}
          />
        </div>
      )}

      {daily && (
        <p className="mb-6 rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900" data-testid="day-cost-note">
          {t("profit.dayNote")} {t("profit.dayPaid", { amount: money(paidOut) })}
        </p>
      )}

      {res && (
        <div className="grid gap-6 lg:grid-cols-2">
          {farm.has_dairy && section("dairy", res.dairy)}
          {farm.has_layer && section("layer", res.layer)}
        </div>
      )}

      {hasOther && (
        <div className="mt-6 flex flex-wrap gap-3 rounded-xl border border-stone-200 bg-white p-4 text-sm" data-testid="profit-elsewhere">
          <span className="text-stone-600">{t("profit.elsewhere")}</span>
          {farm.has_broiler && (
            <Link href="/dashboard/broilers" className="font-medium text-emerald-700 hover:underline">
              {t("nav.broilers")} →
            </Link>
          )}
          {(farm.has_fattening || farm.has_goat) && (
            <Link href="/dashboard/fattening" className="font-medium text-emerald-700 hover:underline">
              {t("nav.fattening")} →
            </Link>
          )}
        </div>
      )}

      <Card className="mt-6 print:hidden" title={t("profit.trendTitle")} description={t("profit.trendDesc")}>
        <Table
          head={[
            t("profit.month"),
            ...(farm.has_dairy ? [t("profit.costLitre"), t("profit.profitDairy")] : []),
            ...(farm.has_layer ? [t("profit.costEgg"), t("profit.profitLayer")] : []),
          ]}
        >
          {[...months].reverse().map((row) => {
            const r = monthResults(row, farm.has_dairy, farm.has_layer, hasOther);
            const label = f.month(row.month);
            return (
              <tr key={row.month}>
                <Td>
                  <Link href={`/dashboard/profit?month=${row.month.slice(0, 7)}`} className="text-emerald-700 hover:underline">{label}</Link>
                </Td>
                {farm.has_dairy && (
                  <>
                    <Td className="text-right tabular-nums">{money2(r.dairy.costPerUnit)}</Td>
                    <Td className={`text-right tabular-nums ${r.dairy.profit >= 0 ? "text-emerald-700" : "text-red-700"}`}>{money(r.dairy.profit)}</Td>
                  </>
                )}
                {farm.has_layer && (
                  <>
                    <Td className="text-right tabular-nums">{money2(r.layer.costPerUnit)}</Td>
                    <Td className={`text-right tabular-nums ${r.layer.profit >= 0 ? "text-emerald-700" : "text-red-700"}`}>{money(r.layer.profit)}</Td>
                  </>
                )}
              </tr>
            );
          })}
        </Table>
      </Card>

      <details className="mt-6 rounded-xl bg-stone-50 print:hidden px-4 py-3 text-sm text-stone-700">
        <summary className="cursor-pointer font-medium text-stone-900">{t("profit.howTitle")}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{t("profit.how1")}</li>
          <li>{t("profit.how2")}</li>
          <li>{t("profit.how3")}</li>
          <li>{t("profit.how4")}</li>
          <li>{t("profit.how5")}</li>
        </ul>
      </details>
    </>
  );
}
