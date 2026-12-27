"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Field, Input, Select } from "@/components/ui";

const REFUNDS = ["credit", "cash"] as const;
type Refund = (typeof REFUNDS)[number];

/** Goods going back to the supplier: how much, what they were worth, and how that was settled. */
export function ReturnFields({
  currency,
  suppliers,
  supplier = "",
  saved,
}: {
  currency: string;
  suppliers: { id: string; name: string }[];
  supplier?: string;
  saved?: { quantity: string; amount: string; refund: Refund };
}) {
  const { t } = useI18n();
  const [refund, setRefund] = useState<Refund>(saved?.refund ?? "credit");
  const credit = refund === "credit";
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("stock.returnQty")}>
          <Input name="quantity" type="number" min="0.001" step="0.001" inputMode="decimal" required defaultValue={saved?.quantity} />
        </Field>
        <Field label={t("stock.returnValue", { cur: currency })}>
          <Input name="amount" type="number" min={credit ? "0.01" : "0"} step="0.01" inputMode="decimal" required={credit} defaultValue={saved?.amount} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-stone-700">{t("stock.refundHow")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {REFUNDS.map((x) => (
            <label
              key={x}
              className={`cursor-pointer rounded-lg border px-2 py-2.5 text-center text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-emerald-600/40 ${
                refund === x ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-stone-300 text-stone-700"
              }`}
            >
              <input type="radio" name="refund" value={x} checked={refund === x} onChange={() => setRefund(x)} className="sr-only" />
              {t(`stock.refund.${x}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={credit ? t("sup.supplier") : t("sup.optional")}>
        <Select name="supplier_id" defaultValue={supplier} required={credit} options={[{ value: "", label: credit ? t("sup.pick") : t("sup.none") }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))]} />
      </Field>
    </>
  );
}
