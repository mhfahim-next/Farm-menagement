import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SaleForm } from "@/components/sale-form";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { Sale } from "@/lib/trade";
import { updateSale } from "../../actions";
import { loadSaleForm } from "../../form-data";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sales.editSale") };
}

/** Corrects one sale; it goes back to the day (or the buyer's account) it was opened from. */
export default async function EditSalePage({ params, searchParams }: PageProps<"/dashboard/sales/[id]/edit">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const { data } = await ctx.supabase.from("sales").select("*").eq("id", id).eq("farm_id", ctx.farm.id).maybeSingle();
  const sale = data as (Sale & { account?: string }) | null;
  if (!sale) notFound();
  const buyerPage = (await searchParams).from === "buyer" && sale.buyer_id ? `/dashboard/buyers/${sale.buyer_id}` : undefined;

  return (
    <>
      <PageHeader title={t("sales.editSale")} action={<ButtonLink href={buyerPage ?? `/dashboard/sales?day=${sale.sale_date}`} variant="secondary">{t("common.back")}</ButtonLink>} />
      <Card className="max-w-xl">
        <SaleForm action={updateSale} {...await loadSaleForm(ctx, sale)} record={sale} successHref={buyerPage} />
      </Card>
    </>
  );
}
