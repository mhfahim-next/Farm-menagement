import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { Payment } from "@/lib/trade";
import { PaymentForm } from "../payment-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sales.editPayment") };
}

/** Corrects money a buyer paid. */
export default async function EditPaymentPage({ params, searchParams }: PageProps<"/dashboard/sales/payment/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const [{ data }, { data: rows }] = await Promise.all([
    supabase.from("buyer_payments").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle(),
    supabase.from("buyer_balances").select("id, name, due, archived").eq("farm_id", farm.id).order("name"),
  ]);
  const record = data as Payment | null;
  if (!record) notFound();
  const buyers = ((rows ?? []) as { id: string; name: string; due: number; archived: boolean }[])
    .filter((b) => !b.archived || b.id === record.buyer_id)
    // Without this payment that buyer would owe so much more.
    .map((b) => ({ ...b, due: Number(b.due) + (b.id === record.buyer_id ? Number(record.amount) : 0) }));
  const back = (await searchParams).from === "buyer" ? `/dashboard/buyers/${record.buyer_id}` : `/dashboard/sales?day=${record.pay_date}`;

  return (
    <>
      <PageHeader title={t("sales.editPayment")} action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>} />
      <Card className="max-w-xl">
        <PaymentForm farm={farm} buyers={buyers} record={record} successHref={back} />
      </Card>
    </>
  );
}
