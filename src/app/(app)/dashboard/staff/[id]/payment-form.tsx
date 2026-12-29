"use client";

import { AccountField } from "@/components/account-field";
import { ActionForm } from "@/components/action-form";
import { DateInput } from "@/components/date-input";
import { useI18n } from "@/components/i18n-provider";
import { Button, Field, Input, Spinner } from "@/components/ui";
import { addStaffPayment } from "../actions";

/** Two big buttons, "Paid salary" and "Gave advance"; month, date and bonus are tucked under "More". */
export function PaymentForm({ staffId, defaultAmount, month, today }: { staffId: string; defaultAmount: number; month: string; today: string }) {
  const { t } = useI18n();
  return (
    <ActionForm
      action={addStaffPayment}
      submit={(pending) => (
        <div className="grid grid-cols-2 gap-2">
          <Button type="submit" name="pay_type" value="salary" disabled={pending}>
            {pending && <Spinner className="mr-2" />}
            {t("staff.paySalary")}
          </Button>
          <Button type="submit" name="pay_type" value="advance" variant="secondary" disabled={pending}>
            {t("staff.payAdvance")}
          </Button>
        </div>
      )}
    >
      <input type="hidden" name="staff_id" value={staffId} />
      <Field label={t("staff.colAmount")}>
        <Input
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          defaultValue={defaultAmount > 0 ? String(defaultAmount) : ""}
          required
          className="text-lg"
        />
      </Field>
      <details className="group rounded-lg border border-stone-200 px-3 py-2 text-sm">
        <summary className="cursor-pointer text-stone-600">{t("staff.moreOptions")}</summary>
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("staff.colForMonth")}>
              <Input name="pay_month" type="month" defaultValue={month} required />
            </Field>
            <Field label={t("staff.colPaidOn")}>
              <DateInput name="paid_on" defaultValue={today} max={today} />
            </Field>
          </div>
          <AccountField />
          <Field label={t("common.notes")}>
            <Input name="note" />
          </Field>
          <div>
            <Button type="submit" name="pay_type" value="bonus" variant="ghost" className="border border-stone-300">
              {t("staff.payBonus")}
            </Button>
            <p className="mt-1 text-xs text-stone-500">{t("staff.bonusNote")}</p>
          </div>
        </div>
      </details>
    </ActionForm>
  );
}
