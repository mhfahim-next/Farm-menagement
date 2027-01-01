import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "@/components/local-link";
import { ActionForm } from "@/components/action-form";
import { EntryFields } from "@/components/entry-fields";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { entryChoices, EXPENSES } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { moduleAllowed } from "@/lib/modules";
import { addTransaction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("money.addIncome") };
}

/** Other income (what is not a sale). Expenses used to be written here too; their old address leads to their own page. */
export default async function NewIncomePage({ searchParams }: PageProps<"/dashboard/finance/new">) {
  if ((await searchParams).type !== "income") redirect(EXPENSES);
  const { farm } = await requireRole(STAFF);
  const { t, options } = await getI18n();

  return (
    <>
      <PageHeader title={t("money.addIncome")} action={<ButtonLink href="/dashboard/finance" variant="secondary">{t("common.back")}</ButtonLink>} />
      <Card className="max-w-xl">
        <ActionForm action={addTransaction} submitLabel={t("common.save")} fullWidthSubmit successHref="/dashboard/finance" successDay="txn_date">
          <EntryFields
            type="income"
            choices={{ expense: { direct: [], guided: [] }, income: entryChoices(options("finance_category"), "income", farm) }}
            currency={farm.currency}
            today={today()}
            modules={options("txn_module").filter((m) => moduleAllowed(farm, m.value)).map(({ value, label }) => ({ value, label }))}
          />
        </ActionForm>
      </Card>
      <p className="mt-4 text-sm">
        <Link href={EXPENSES} className="font-medium text-emerald-700 hover:underline">{t("money.ratherExpense")}</Link>
      </p>
    </>
  );
}
