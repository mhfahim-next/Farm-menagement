import type { Metadata } from "next";
import { SaleForm } from "@/components/sale-form";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { Product } from "@/lib/trade";
import { addSale } from "../actions";
import { loadSaleForm } from "../form-data";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sales.newSale") };
}

export default async function NewSalePage({ searchParams }: PageProps<"/dashboard/sales/new">) {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const { buyer, product, flock } = await searchParams;

  return (
    <>
      <PageHeader
        title={t("sales.newSale")}
        description={t("sales.newSaleDesc")}
        action={<ButtonLink href="/dashboard/sales" variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-xl">
        <SaleForm
          action={addSale}
          {...await loadSaleForm(ctx)}
          presetBuyer={typeof buyer === "string" ? buyer : undefined}
          presetProduct={typeof product === "string" ? (product as Product) : undefined}
          presetFlock={typeof flock === "string" ? flock : undefined}
        />
      </Card>
    </>
  );
}
