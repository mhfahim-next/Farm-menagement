import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import Link from "@/components/local-link";
import { OverviewBoard, WidgetLoading, type WidgetChoice } from "@/components/overview-board";
import { EmptyState } from "@/components/ui";
import { WidgetBoundary } from "@/components/widget-boundary";
import { Widget } from "@/components/widgets";
import { requireFarm } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { keepsCattle } from "@/lib/modules";
import { herd, loadLayout } from "@/lib/overview-data";
import { allowedWidgets, cleanLayout, startingLayout, WIDGET_GROUPS, nameEnding, WIDGETS } from "@/lib/widgets";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("overview.meta") };
}

export default async function OverviewPage() {
  const [{ farm, role }, { t, f }] = await Promise.all([requireFarm(), getI18n()]);
  if (role === "vet") redirect("/dashboard/health");
  const saved = await loadLayout();
  const starting = startingLayout(farm, role);
  const layout = saved ? cleanLayout(saved, farm, role) : starting;
  const choices: WidgetChoice[] = WIDGET_GROUPS.flatMap((group) =>
    allowedWidgets(farm, role)
      .filter((id) => WIDGETS[id].group === group)
      .map((id) => ({ id, label: t(`widget.name.${id}${nameEnding(id, farm)}` as `widget.name.${typeof id}`), group, groupLabel: t(`widget.group.${group}`) })),
  );

  return (
    <>
      <OverviewBoard
        // Another farm has a layout of its own.
        key={farm.id}
        title={t("overview.title")}
        description={`${farm.name} · ${f.weekday(today())}, ${f.date(today())}`}
        initial={layout}
        starting={starting}
        choices={choices}
        canArrange={saved !== undefined}
        widgets={Object.fromEntries(
          layout.map((id) => [
            id,
            <WidgetBoundary key={id}>
              <Suspense fallback={<WidgetLoading />}>
                <Widget id={id} />
              </Suspense>
            </WidgetBoundary>,
          ]),
        )}
      />
      {keepsCattle(farm) && (
        <WidgetBoundary>
          <Suspense>
            <FirstSteps />
          </Suspense>
        </WidgetBoundary>
      )}
    </>
  );
}

/** A farm without a single animal: where to begin. */
async function FirstSteps() {
  const [{ farm }, { t }, animals] = await Promise.all([requireFarm(), getI18n(), herd()]);
  if (animals.length > 0) return null;
  return (
    <div className="mt-6">
      <EmptyState title={t("overview.startTitle")}>
        <Link href="/dashboard/cattle" className="text-emerald-700 hover:underline">{t("overview.addFirstCow")}</Link>{" "}
        {farm.has_layer && (
          <>
            {t("overview.or")} <Link href="/dashboard/flocks" className="text-emerald-700 hover:underline">{t("overview.addFlock")}</Link>
          </>
        )}
      </EmptyState>
    </div>
  );
}
