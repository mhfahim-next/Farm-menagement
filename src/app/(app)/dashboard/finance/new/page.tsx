import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ActionForm } from "@/components/action-form";
import { EntryFields } from "@/components/entry-fields";
import { ButtonLink, Card, PageHeader } from "@/components/ui";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { entryChoices, type EntryType } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { moduleAllowed } from "@/lib/modules";
import { addTransaction } from "../actions";

const typeOf = (v: unknown): EntryType => (v === "income" ? "income" : "expense");

export async function generateMetadata({ searchParams }: PageProps<"/dashboard/finance/new">): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t(typeOf((await searchParams).type) === "income" ? "money.addIncome" : "money.addExpense") };
}

export default async function NewTransactionPage({ searchParams }: PageProps<"/dashboard/finance/new">) {
  const { farm, role } = await requireRole(STAFF);
  const { t, options } = await getI18n();
  const type = typeOf((await searchParams).type);
  const manager = MANAGERS.includes(role);
  const categories = options("finance_category");
  const other = type === "income" ? "expense" : "income";

  return (
    <>
      <PageHeader
        title={t(type === "income" ? "money.addIncome" : "money.addExpense")}
        action={<ButtonLink href="/dashboard/finance" variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-xl">
        <ActionForm key={type} action={addTransaction} submitLabel={t("common.save")} fullWidthSubmit successHref="/dashboard/finance" successDay="txn_date">
          <EntryFields
            type={type}
            choices={{ expense: entryChoices(categories, "expense", farm, manager), income: entryChoices(categories, "income", farm, manager) }}
            currency={farm.currency}
            today={today()}
            modules={options("txn_module").filter((m) => moduleAllowed(farm, m.value)).map(({ value, label }) => ({ value, label }))}
          />
        </ActionForm>
      </Card>
      <p className="mt-4 text-sm">
        <Link href={`/dashboard/finance/new?type=${other}`} className="font-medium text-emerald-700 hover:underline">
          {t(other === "income" ? "money.ratherIncome" : "money.ratherExpense")}
        </Link>
      </p>
    </>
  );
}
