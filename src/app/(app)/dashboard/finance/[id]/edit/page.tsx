import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import { EntryFields, type EntryRecord } from "@/components/entry-fields";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { entryChoices, EXPENSES, fromExpenses } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { moduleAllowed } from "@/lib/modules";
import { deleteTransaction, updateTransaction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("money.editTitle") };
}

export default async function EditTransactionPage({ params, searchParams }: PageProps<"/dashboard/finance/[id]/edit">) {
  const { id } = await params;
  const { supabase, farm, role } = await requireRole(STAFF);
  const { t, options } = await getI18n();
  const { data } = await supabase
    .from("transactions")
    .select("id, txn_date, txn_type, module, category, amount, quantity, unit_price, description, account")
    .eq("id", id)
    .eq("farm_id", farm.id)
    .maybeSingle();
  const record = data as EntryRecord | null;
  if (!record) notFound();
  const manager = MANAGERS.includes(role);
  // A category the admin has hidden since is still offered for its own type.
  const categories = options("finance_category", record.category).map((o) => (o.value === record.category && !o.meta.txn_type ? { ...o, meta: { txn_type: record.txn_type } } : o));
  const listed = fromExpenses(await searchParams);
  const back = listed ? EXPENSES : `/dashboard/finance?day=${record.txn_date}`;

  return (
    <>
      <PageHeader title={t("money.editTitle")} action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>} />
      <Card className="max-w-xl">
        <ActionForm action={updateTransaction} submitLabel={t("common.save")} fullWidthSubmit successHref={listed ? EXPENSES : "/dashboard/finance"} successDay={listed ? undefined : "txn_date"}>
          <EntryFields
            type={record.txn_type}
            choices={{ expense: entryChoices(categories, "expense", farm, record.category), income: entryChoices(categories, "income", farm, record.category) }}
            currency={farm.currency}
            today={today()}
            modules={options("txn_module", record.module).filter((m) => m.value === record.module || moduleAllowed(farm, m.value)).map(({ value, label }) => ({ value, label }))}
            record={record}
          />
        </ActionForm>
      </Card>
      {manager && (
        <div className="mt-4 max-w-xl">
          <ConfirmForm action={deleteTransaction} fields={{ id: record.id }} label={t("common.delete")} confirm={t("money.confirmDelete")} variant="danger" successHref={back} />
        </div>
      )}
    </>
  );
}
