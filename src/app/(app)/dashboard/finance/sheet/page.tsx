import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CashSheet } from "@/components/cash-sheet";
import { PeriodBar } from "@/components/period-bar";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { READERS, requireRole } from "@/lib/auth";
import { cashSheet, cashStart } from "@/lib/cash";
import { periodOf } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("cash.sheet") };
}

/** The cash and bank sheet: one line for every day of a month. */
export default async function CashSheetPage({ searchParams }: PageProps<"/dashboard/finance/sheet">) {
  const ctx = await requireRole(READERS);
  const { farm, role } = ctx;
  const { t } = await getI18n();
  if (!(await cashStart(ctx))) redirect("/dashboard/finance");
  const { month } = await searchParams;
  const now = today();
  const asked = periodOf({ month }, now);
  const period = asked.mode === "month" ? asked : periodOf({ month: now.slice(0, 7) }, now);
  const rows = await cashSheet(ctx, period.from, period.to < now ? period.to : now);

  return (
    <>
      {/* Seven columns of money fit an A4 page in small print; cash on one page, bank on the next. */}
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } [data-testid^="sheet-"] table { font-size: 9px; } [data-testid^="sheet-"] :is(th, td) { padding: 2px 4px; } [data-testid="sheet-bank"] { break-before: page; } }`}</style>
      <div className="print:hidden">
        <PageHeader title={t("cash.sheet")} description={t("cash.sheetDesc")} action={<ButtonLink href="/dashboard/finance" variant="secondary">{t("common.back")}</ButtonLink>} />
      </div>
      <PeriodBar path="/dashboard/finance/sheet" period={period} kind="cashbook" monthOnly role={role} farmName={farm.name} title={t("cash.sheet")} />
      <Card>{rows.length === 0 ? <EmptyState title={t("cash.noneMonth")} /> : <CashSheet rows={rows} currency={farm.currency} />}</Card>
    </>
  );
}
