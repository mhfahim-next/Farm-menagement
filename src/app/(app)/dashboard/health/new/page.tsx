import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HealthForm } from "@/components/health-form";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { requireWriter } from "@/lib/auth";
import { healthStock } from "@/lib/health-stock";
import { milkingCategories } from "@/lib/cattle";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { recordHealth } from "../actions";
import { keepsAnimals } from "@/lib/modules";
import type { HealthRecordType } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("health.recordTitle") };
}

export default async function NewHealthPage({ searchParams }: PageProps<"/dashboard/health/new">) {
  const { supabase, farm, role } = await requireWriter();
  if (!keepsAnimals(farm)) notFound();
  const { t, o, rows, options } = await getI18n();
  const { type } = await searchParams;
  const kind = options("health_type").find((x) => x.value === type)?.value as HealthRecordType | undefined;
  const { data } = await supabase
    .from("cattle")
    .select("id, tag_number, name, category")
    .eq("farm_id", farm.id)
    .eq("status", "active")
    .is("deleted_at", null)
    .order("tag_number");
  const stock = await healthStock(supabase, farm.id, role);
  const active = data ?? [];
  const milking = milkingCategories(rows);

  return (
    <>
      <PageHeader
        title={kind ? t("health.addType", { type: o("health_type", kind) }) : t("health.recordTitle")}
        description={t("health.recordDesc")}
        action={<ButtonLink href={kind ? `/dashboard/health?type=${kind}` : "/dashboard/health"} variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-2xl">
        {active.length === 0 ? (
          <EmptyState title={t("health.noActiveTitle")}>{t("health.noActiveBody")}</EmptyState>
        ) : (
          <HealthForm
            action={recordHealth}
            today={today()}
            currency={farm.currency}
            successHref={kind ? `/dashboard/health?type=${kind}` : "/dashboard/health"}
            defaultType={kind}
            stock={stock}
            animals={active.map((c) => ({
              id: c.id,
              label: `${c.tag_number}${c.name ? ` · ${c.name}` : ""}`,
              milking: milking.includes(c.category),
            }))}
          />
        )}
      </Card>
    </>
  );
}
