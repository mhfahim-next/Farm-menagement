import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountField } from "@/components/account-field";
import { ActionForm } from "@/components/action-form";
import { DateInput } from "@/components/date-input";
import { ButtonLink, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { cashOn, cashStart } from "@/lib/cash";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { addCashMove, countCash, saveCashStart } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("cash.title") };
}

/** Money in hand: owner's money in or out, counting it, and the starting amount. */
export default async function CashPage({ searchParams }: PageProps<"/dashboard/finance/cash">) {
  const { kind } = await searchParams;
  const ctx = await requireRole(STAFF);
  const { farm, role } = ctx;
  const { t, f } = await getI18n();
  const start = await cashStart(ctx);
  if (start === undefined) redirect("/dashboard/finance");
  const [cashNow, bankNow] = start ? await Promise.all([cashOn(ctx, today(1), "cash"), cashOn(ctx, today(1), "bank")]) : [null, null];
  const manager = MANAGERS.includes(role);
  const amount = t("finance.amountWith", { cur: farm.currency });

  return (
    <>
      <PageHeader title={t("cash.title")} description={t("cash.desc")} action={<ButtonLink href="/dashboard/finance" variant="secondary">{t("common.back")}</ButtonLink>} />
      <div className="grid max-w-4xl items-start gap-6 md:grid-cols-2">
        {start && (
          <>
            <Card title={t("cash.moveTitle")} description={t("cash.moveDesc")}>
              <ActionForm action={addCashMove} submitLabel={t("common.save")} successHref="/dashboard/finance" successDay="entry_date">
                <Field label={t("cash.what")}>
                  <Select name="kind" defaultValue={kind === "deposit" ? "deposit" : "take"} options={[{ value: "take", label: t("cash.take") }, { value: "put", label: t("cash.put") }, { value: "deposit", label: t("cash.deposit") }, { value: "withdraw", label: t("cash.withdraw") }]} />
                </Field>
                <AccountField label={t("cash.accountOwner")} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label={amount}>
                    <Input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" required />
                  </Field>
                  <Field label={t("common.date")}>
                    <DateInput name="entry_date" defaultValue={today()} min={start.start_date} max={today()} required />
                  </Field>
                </div>
                <Field label={t("cash.note")}>
                  <Input name="notes" maxLength={500} placeholder={t("cash.notePlaceholder")} />
                </Field>
              </ActionForm>
            </Card>
            <div id="count" className="scroll-mt-20">
            <Card title={t("cash.countTitle")} description={t("cash.countDesc")}>
              <p className="mb-4 rounded-lg bg-stone-50 px-3 py-2 text-sm" data-testid="cash-now">
                {t("cash.bookNow")}: {t("cash.accountName.cash")} <span className="font-semibold tabular-nums">{f.money(cashNow ?? 0, farm.currency)}</span> · {t("cash.accountName.bank")}{" "}
                <span className="font-semibold tabular-nums">{f.money(bankNow ?? 0, farm.currency)}</span>
              </p>
              <ActionForm action={countCash} submitLabel={t("cash.countButton")} successHref="/dashboard/finance">
                <AccountField label={t("cash.countWhich")} />
                <Field label={t("cash.counted", { cur: farm.currency })}>
                  <Input name="counted" type="number" inputMode="decimal" step="0.01" min="0" required />
                </Field>
                <Field label={t("cash.note")}>
                  <Input name="notes" maxLength={500} />
                </Field>
              </ActionForm>
            </Card>
            </div>
          </>
        )}
        {manager ? (
          <Card title={t("cash.startTitle")} description={t(start ? "cash.startAgain" : "cash.startDesc")}>
            <ActionForm action={saveCashStart} submitLabel={t(start ? "common.save" : "cash.startButton")} successHref="/dashboard/finance">
              <Field label={t("cash.startDay")}>
                <DateInput name="start_date" defaultValue={start?.start_date ?? today()} max={today()} required />
              </Field>
              <Field label={t("cash.startAmount", { cur: farm.currency })} hint={t("cash.startHint")}>
                <Input name="amount" type="number" inputMode="decimal" step="0.01" defaultValue={start ? String(start.amount) : undefined} required />
              </Field>
              <Field label={t("cash.startBank", { cur: farm.currency })} hint={t("cash.startBankHint")}>
                <Input name="bank_amount" type="number" inputMode="decimal" step="0.01" defaultValue={start ? String(start.bank_amount) : "0"} required />
              </Field>
            </ActionForm>
          </Card>
        ) : (
          !start && <p className="text-sm text-stone-600">{t("cash.askOwner")}</p>
        )}
      </div>
    </>
  );
}
