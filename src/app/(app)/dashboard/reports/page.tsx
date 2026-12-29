import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ReportList, type ReportCard } from "@/components/report-list";
import { ButtonLink, PageHeader } from "@/components/ui";
import { requireRole, READERS, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { getPlanContext } from "@/lib/plans";
import { keepsAnimals, keepsPoultry, type FarmKinds } from "@/lib/modules";
import type { Kind } from "@/lib/report-data";
import { datePresets } from "@/lib/report-sums";
import { isSummary, mayRead } from "@/lib/summary-reports";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("reports.meta") };
}

type Entry = { kind: Kind; uses: ReportCard["uses"]; if?: (farm: FarmKinds) => boolean };
const dairy = (f: FarmKinds) => f.has_dairy;

/** Reports added on 28 and 29 December 2026 say "New" until this day. */
const NEW_UNTIL = "2027-01-31";

const GROUPS: { key: "summary" | "money" | "milk" | "animals" | "poultry" | "stock"; reports: Entry[] }[] = [
  { key: "summary", reports: [{ kind: "monthly", uses: "month" }, { kind: "upcoming", uses: "none" }] },
  { key: "money", reports: [{ kind: "finance", uses: "range" }, { kind: "costs", uses: "range" }, { kind: "sales", uses: "range" }, { kind: "dues", uses: "none" }] },
  { key: "milk", reports: [{ kind: "milkbook", uses: "month", if: dairy }, { kind: "milkyear", uses: "year", if: dairy }, { kind: "milkdaily", uses: "range", if: keepsAnimals }, { kind: "milk", uses: "range", if: keepsAnimals }, { kind: "cows", uses: "range", if: keepsAnimals }, { kind: "milkstock", uses: "range", if: dairy }] },
  { key: "animals", reports: [{ kind: "cattle", uses: "none", if: keepsAnimals }, { kind: "weights", uses: "range", if: keepsAnimals }, { kind: "health", uses: "range", if: keepsAnimals }, { kind: "breeding", uses: "range", if: keepsAnimals }] },
  { key: "poultry", reports: [{ kind: "flocks", uses: "range", if: keepsPoultry }] },
  { key: "stock", reports: [{ kind: "stocknow", uses: "none" }, { kind: "stock", uses: "range" }, { kind: "payroll", uses: "month" }] },
];

export default async function ReportsPage() {
  const { farm, role } = await requireRole(READERS);
  const { t } = await getI18n();
  const { plan } = await getPlanContext();
  const allowed = Boolean(plan?.can_export);
  const canDownload = allowed && STAFF.includes(role); // the export refuses view-only members
  const canUpgrade = role === "owner" || role === "manager";
  const groups = GROUPS.map((g) => ({
    key: g.key,
    title: t(`reports.group.${g.key}`),
    reports: g.reports
      .filter((r) => mayRead(r.kind, role) && (!r.if || r.if(farm)))
      .map((r) => ({ kind: r.kind, uses: r.uses, isNew: isSummary(r.kind) && today() <= NEW_UNTIL, title: t(`reports.${r.kind as "sales"}`), description: t(`reports.${r.kind as "sales"}Desc`) })),
  })).filter((g) => g.reports.length > 0);

  return (
    <>
      <PageHeader title={t("reports.title")} description={t("reports.desc")} />

      {!allowed && (
        <div data-testid="reports-locked" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-900">
          <div>
            <p className="font-semibold">{t("reports.lockedTitle")}</p>
            <p className="text-sm">{t("reports.lockedBody")}</p>
          </div>
          {canUpgrade && <ButtonLink href="/dashboard/plan">{t("plan.upgradeNow")}</ButtonLink>}
        </div>
      )}

      <ReportList groups={groups} presets={datePresets(today())} today={today()} canDownload={canDownload} />
      <p className="mt-6 text-sm text-stone-500">
        <Link href="/dashboard/plan" className="text-emerald-700 hover:underline">
          {t("nav.plan")}
        </Link>
      </p>
    </>
  );
}
