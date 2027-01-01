import type { Metadata } from "next";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PaymentForm } from "./payment-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sales.receivePayment") };
}

export default async function PaymentPage({ searchParams }: PageProps<"/dashboard/sales/payment">) {
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const { buyer, from } = await searchParams;
  const { data } = await supabase.from("buyer_balances").select("id, name, due, archived").eq("farm_id", farm.id).order("due", { ascending: false });
  const preset = typeof buyer === "string" ? buyer : "";
  const buyers = ((data ?? []) as { id: string; name: string; due: number; archived: boolean }[]).filter((b) => !b.archived || b.id === preset || Number(b.due) > 0);
  const back = from === "list" ? "/dashboard/buyers" : preset ? `/dashboard/buyers/${preset}` : "/dashboard/sales";

  return (
    <>
      <PageHeader
        title={t("sales.receivePayment")}
        description={t("sales.receivePaymentDesc")}
        action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-xl">
        {buyers.length === 0 ? (
          <EmptyState title={t("sales.noBuyers")} />
        ) : (
          <PaymentForm farm={farm} buyers={buyers} buyer={preset} successHref={back} />
        )}
      </Card>
    </>
  );
}
