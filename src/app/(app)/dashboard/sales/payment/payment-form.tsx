import { ActionForm } from "@/components/action-form";
import { DateInput } from "@/components/date-input";
import { Field, Input, Select } from "@/components/ui";
import type { FarmContext } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { PAY_METHODS, type Payment } from "@/lib/trade";
import { addPayment, updatePayment } from "../actions";

/** Money a buyer gave for older dues: new (`buyer` may be chosen already), or `record` being corrected. */
export async function PaymentForm({ farm, buyers, buyer, record, successHref }: { farm: FarmContext["farm"]; buyers: { id: string; name: string; due: number }[]; buyer?: string; record?: Payment; successHref: string }) {
  const { t, f } = await getI18n();
  const picked = buyers.find((b) => b.id === buyer);
  return (
    <ActionForm action={record ? updatePayment : addPayment} submitLabel={t("common.save")} successHref={successHref}>
      {record && <input type="hidden" name="id" value={record.id} />}
      <Field label={t("sales.buyer")}>
        <Select
          name="buyer_id"
          defaultValue={record?.buyer_id ?? picked?.id ?? ""}
          required
          options={[
            { value: "", label: t("sales.pickBuyer") },
            ...buyers.map((b) => ({ value: b.id, label: Number(b.due) > 0 ? `${b.name} · ${t("sales.owes", { amount: f.money(Number(b.due), farm.currency) })}` : b.name })),
          ]}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("finance.amountWith", { cur: farm.currency })}>
          <Input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required defaultValue={record ? Number(record.amount) : picked && Number(picked.due) > 0 ? Number(picked.due) : ""} />
        </Field>
        <Field label={t("common.date")}>
          <DateInput name="pay_date" defaultValue={record?.pay_date ?? today()} max={today()} required />
        </Field>
      </div>
      <Field label={t("sales.method")}>
        <Select name="method" defaultValue={record?.method} options={PAY_METHODS.map((m) => ({ value: m, label: t(`sales.methodName.${m}`) }))} />
      </Field>
      <Field label={t("common.notes")}>
        <Input name="notes" maxLength={500} defaultValue={record?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
