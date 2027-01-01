"use client";

import { useState } from "react";
import type { ActionState } from "@/lib/types";
import { AccountField } from "./account-field";
import { ActionForm } from "./action-form";
import { DateInput } from "./date-input";
import { tile } from "./entry-fields";
import { useI18n } from "./i18n-provider";
import { Field, Input, Select } from "./ui";

/** A worker and what they are owed; below zero they had an advance. */
export type PayWorker = { id: string; name: string; balance: number };

/** Wages written as an expense: who, salary / advance / bonus, how much. */
export function StaffPayForm({
  action,
  workers,
  currency,
  today,
  successHref,
  record,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  workers: PayWorker[];
  currency: string;
  today: string;
  /** Go here after saving; left out when the page stays open for the next one. */
  successHref?: string;
  /** Edit mode: money already given. */
  record?: { id: string; type: "salary" | "advance" | "bonus"; amount: number; paidOn: string; month: string; account: string; note: string };
}) {
  const { t, f } = useI18n();
  const [who, setWho] = useState(workers.length === 1 ? workers[0].id : "");
  const [type, setType] = useState<"salary" | "advance" | "bonus">(record?.type ?? "salary");
  // What was typed; until then a salary starts as what the worker is owed.
  const [typed, setTyped] = useState<string | null>(record ? String(record.amount) : null);
  const worker = workers.find((w) => w.id === who);
  const owed = worker && type === "salary" && worker.balance > 0 ? String(worker.balance) : "";
  const standing = (n: number) =>
    n > 0 ? t("staff.dueAmount", { amount: f.money(n, currency) }) : n < 0 ? t("staff.advanceAmount", { amount: f.money(-n, currency) }) : t("staff.settled");

  return (
    <ActionForm action={action} submitLabel={t("common.save")} fullWidthSubmit successHref={successHref}>
      {record && <input type="hidden" name="id" value={record.id} />}
      {record ? <input type="hidden" name="staff_id" value={who} /> : <Field label={t("money.whichWorker")}>
        <Select
          name="staff_id"
          required
          value={who}
          onChange={(e) => {
            setWho(e.target.value);
            setTyped(null);
          }}
          options={[{ value: "", label: t("money.pickWorker") }, ...workers.map((w) => ({ value: w.id, label: `${w.name} · ${standing(w.balance)}` }))]}
        />
      </Field>}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("money.gaveWhat")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {(["salary", "advance", "bonus"] as const).map((x) => (
            <label key={x} className={`${tile} px-2 py-2.5`}>
              <input type="radio" name="pay_type" value={x} checked={type === x} onChange={() => setType(x)} className="absolute inset-0 cursor-pointer opacity-0" />
              {t(`money.pay.${x}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t("money.howMuch", { cur: currency })} hint={type === "bonus" ? t("staff.bonusNote") : undefined}>
        <Input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required value={typed ?? owed} onChange={(e) => setTyped(e.target.value)} className="text-xl font-semibold sm:text-xl" />
      </Field>
      <AccountField defaultValue={record?.account} />
      <details open={record ? true : undefined} onInvalidCapture={(e) => { e.currentTarget.open = true; }} className="rounded-lg border border-stone-200 px-3">
        <summary className="cursor-pointer py-3 text-sm font-medium text-emerald-700">{t("money.moreSalary")}</summary>
        <div className="grid gap-4 pb-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("staff.colPaidOn")}>
              <DateInput name="paid_on" defaultValue={record?.paidOn ?? today} max={today} required />
            </Field>
            <Field label={t("staff.colForMonth")}>
              <Input name="pay_month" type="month" defaultValue={record?.month ?? today.slice(0, 7)} required />
            </Field>
          </div>
          <Field label={t("common.notes")}>
            <Input name="note" defaultValue={record?.note} />
          </Field>
        </div>
      </details>
    </ActionForm>
  );
}
