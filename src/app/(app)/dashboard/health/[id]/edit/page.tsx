import type { Metadata } from "next";
import Link from "@/components/local-link";
import { notFound } from "next/navigation";
import { HealthForm } from "@/components/health-form";
import { ConfirmForm } from "@/components/confirm-form";
import { Card, PageHeader } from "@/components/ui";
import { MANAGERS, requireWriter } from "@/lib/auth";
import { healthStock } from "@/lib/health-stock";
import { animalLabel } from "@/lib/cattle";
import { EXPENSES, fromExpenses } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import type { HealthRecord } from "@/lib/types";
import { deleteHealth, updateHealth } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("health.editTitle") };
}

export default async function EditHealthPage({ params, searchParams }: PageProps<"/dashboard/health/[id]/edit">) {
  const { id } = await params;
  const { supabase, farm, role } = await requireWriter();
  const { t } = await getI18n();

  const { data } = await supabase.from("health_records").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle();
  const record = data as HealthRecord | null;
  if (!record) notFound();
  const { data: cow } = await supabase
    .from("cattle")
    .select("id, tag_number, name")
    .eq("id", record.cattle_id)
    .eq("farm_id", farm.id)
    .maybeSingle();

  const listed = fromExpenses(await searchParams);
  const back = listed ? EXPENSES : cow ? `/dashboard/cattle/${cow.id}` : "/dashboard/health";

  return (
    <>
      <PageHeader
        title={t("health.editTitle")}
        description={cow ? animalLabel(cow) : undefined}
        action={
          <Link href={back} className="text-sm text-stone-500 hover:text-stone-900">
            {t("common.back")}
          </Link>
        }
      />
      <Card className="max-w-xl">
        <HealthForm action={updateHealth} today={today()} currency={farm.currency} record={record} successHref={listed ? EXPENSES : undefined} stock={await healthStock(supabase, farm.id, role, record.stock_item_id)} />
      </Card>
      {MANAGERS.includes(role) && (
        <div className="mt-4 max-w-xl">
          <ConfirmForm
            action={deleteHealth}
            fields={{ id: record.id }}
            label={t("common.delete")}
            confirm={t("health.confirmDelete")}
            variant="danger"
            successHref={back}
          />
        </div>
      )}
    </>
  );
}
