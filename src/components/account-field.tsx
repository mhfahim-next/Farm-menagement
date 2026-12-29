"use client";

import { useI18n } from "./i18n-provider";
import { Field, Select } from "./ui";

/** Did the money go through the cash box or the bank (bKash and the like count as bank)? */
export function AccountField({ defaultValue = "cash", label }: { defaultValue?: string; label?: string }) {
  const { t } = useI18n();
  return (
    <Field label={label ?? t("cash.account")}>
      <Select name="account" defaultValue={defaultValue} options={(["cash", "bank"] as const).map((a) => ({ value: a, label: t(`cash.accountName.${a}`) }))} />
    </Field>
  );
}
