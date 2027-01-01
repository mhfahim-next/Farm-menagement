import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { SupplierFields } from "@/components/supplier-fields";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { createSupplier } from "../../inventory/actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sup.new") };
}

export default async function NewSupplierPage() {
  const { farm } = await requireRole(STAFF);
  const i18n = await getI18n();
  const { t } = i18n;
  return (
    <>
      <PageHeader
        title={t("sup.new")}
        description={t("sup.newDesc")}
        action={<ButtonLink href="/dashboard/suppliers" variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-xl">
        <ActionForm action={createSupplier} submitLabel={t("common.save")}>
          <SupplierFields i18n={i18n} currency={farm.currency} />
        </ActionForm>
      </Card>
    </>
  );
}
