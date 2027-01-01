import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StaffPayForm } from "@/components/staff-pay-form";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { MANAGERS, requireRole } from "@/lib/auth";
import { EXPENSES, fromExpenses } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { updateStaffPayment } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("money.editTitle") };
}

/** Corrects money already given to a worker. */
export default async function EditStaffPaymentPage({ params, searchParams }: PageProps<"/dashboard/staff/payment/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t } = await getI18n();
  const { data: pay } = await supabase.from("staff_payments").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle();
  if (!pay) notFound();
  const { data: worker } = await supabase.from("staff").select("id, name").eq("id", pay.staff_id).eq("farm_id", farm.id).maybeSingle();
  if (!worker) notFound();
  const back = fromExpenses(await searchParams) ? EXPENSES : `/dashboard/staff/${worker.id}`;

  return (
    <>
      <PageHeader title={t("money.editTitle")} description={worker.name} action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>} />
      <Card className="max-w-xl">
        <StaffPayForm
          action={updateStaffPayment}
          workers={[{ id: worker.id, name: worker.name, balance: 0 }]}
          currency={farm.currency}
          today={today()}
          successHref={back}
          record={{ id: pay.id, type: pay.pay_type, amount: Number(pay.amount), paidOn: pay.paid_on, month: String(pay.pay_month).slice(0, 7), account: pay.account, note: pay.note ?? "" }}
        />
      </Card>
    </>
  );
}
