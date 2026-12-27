import type { I18n } from "@/lib/i18n/core";
import type { Supplier } from "@/lib/trade";
import { Field, Input } from "./ui";

/** Supplier name, phone and what was owed before the app (used by the add and edit forms). */
export function SupplierFields({ i18n, supplier, currency }: { i18n: I18n; supplier?: Supplier; currency: string }) {
  const { t } = i18n;
  return (
    <>
      <Field label={t("sup.name")} hint={t("sup.nameHint")}>
        <Input name="name" defaultValue={supplier?.name ?? ""} required maxLength={80} />
      </Field>
      <Field label={t("sales.phone")}>
        <Input name="phone" type="tel" inputMode="tel" defaultValue={supplier?.phone ?? ""} maxLength={20} placeholder="01XXXXXXXXX" />
      </Field>
      <Field label={t("sup.opening", { cur: currency })} hint={t("sup.openingHint")}>
        <Input name="opening_due" type="number" step="0.01" defaultValue={Number(supplier?.opening_due ?? 0) || ""} placeholder="0" />
      </Field>
      <Field label={t("common.notes")}>
        <Input name="notes" defaultValue={supplier?.notes ?? ""} maxLength={500} />
      </Field>
    </>
  );
}
