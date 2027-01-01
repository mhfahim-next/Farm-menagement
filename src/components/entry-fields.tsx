"use client";

import { useState } from "react";
import Link from "@/components/local-link";
import type { EntryChoice, EntryChoices, EntryType } from "@/lib/finance";
import { DateInput } from "./date-input";
import { useI18n } from "./i18n-provider";
import { Field, Input, Select } from "./ui";

export type EntryRecord = {
  id: string;
  txn_date: string;
  txn_type: EntryType;
  module: string;
  category: string;
  amount: number;
  quantity: number | null;
  unit_price: number | null;
  description: string | null;
  account: string;
};

const chosen = "has-checked:border-emerald-700 has-checked:bg-emerald-50 has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-emerald-600";
export const tile = `relative cursor-pointer rounded-lg border-2 border-stone-200 text-center text-sm text-stone-800 hover:border-emerald-300 ${chosen}`;

/**
 * Money spent or earned: pick what it was, type how much, say where it came from.
 * Date, quantity × rate, section and note wait under "More" with sensible defaults.
 */
export function EntryFields({
  type: first,
  choices,
  currency,
  today,
  modules,
  record,
  category,
}: {
  type: EntryType;
  choices: Record<EntryType, EntryChoices>;
  currency: string;
  today: string;
  modules: { value: string; label: string }[];
  record?: EntryRecord;
  /** Already picked outside this form: no choices are shown. */
  category?: string;
}) {
  const { t, f } = useI18n();
  const [type, setType] = useState(first);
  const [here, setHere] = useState(false);
  const [qty, setQty] = useState(record?.quantity != null ? String(record.quantity) : "");
  const [rate, setRate] = useState(record?.unit_price != null ? String(record.unit_price) : "");
  const [manual, setManual] = useState(record ? String(record.amount) : "");

  const { direct, guided } = choices[type];
  const q = Number(qty);
  const r = Number(rate);
  const calculated = qty !== "" && rate !== "" && q > 0 && r >= 0;
  const expense = type === "expense";

  const pick = (c: EntryChoice) => (
    <label key={`${type}-${c.value}`} className={`${tile} flex min-h-20 flex-col items-center justify-center gap-1 px-1 py-2 leading-tight`}>
      <input type="radio" name="category" value={c.value} required defaultChecked={record?.category === c.value} className="absolute inset-0 cursor-pointer opacity-0" />
      <span aria-hidden className="text-2xl leading-none">{c.icon}</span>
      <span className="[overflow-wrap:anywhere]">{c.label}</span>
    </label>
  );

  return (
    <>
      {record && <input type="hidden" name="id" value={record.id} />}
      {record ? (
        <div className="grid grid-cols-2 gap-2">
          {(["expense", "income"] as const).map((x) => (
            <label key={x} className={`${tile} px-3 py-2`}>
              <input type="radio" name="txn_type" value={x} checked={type === x} onChange={() => setType(x)} className="absolute inset-0 cursor-pointer opacity-0" />
              {t(x === "expense" ? "finance.expenses" : "finance.income")}
            </label>
          ))}
        </div>
      ) : (
        <input type="hidden" name="txn_type" value={type} />
      )}

      {category ? <input type="hidden" name="category" value={category} /> : <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-stone-700">{t(expense ? "money.whatExpense" : "money.whatIncome")}</legend>
        <div className="grid grid-cols-3 gap-2" data-testid="entry-categories">
          {direct.map(pick)}
          {(here || record) && guided.map(pick)}
        </div>
      </fieldset>}

      {!record && !category && guided.length > 0 && (
        <div className="rounded-lg bg-stone-50 px-3 py-2">
          {here ? (
            <p className="text-sm text-amber-800">{t("money.notTwice")}</p>
          ) : (
            <>
              <p className="text-sm font-medium text-stone-700">{t("money.ownPage")}</p>
              <ul className="divide-y divide-stone-200">
                {guided.map((g) => (
                  <li key={g.value}>
                    <Link href={g.href} className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium text-emerald-700 hover:underline">
                      <span>
                        <span aria-hidden className="mr-2">{g.icon}</span>
                        {g.label}
                      </span>
                      <span aria-hidden>→</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setHere(true)} className="min-h-10 text-left text-xs text-stone-600 underline" data-testid="write-here">
                {t("money.writeHere")}
              </button>
            </>
          )}
        </div>
      )}

      <Field label={t("money.howMuch", { cur: currency })} hint={calculated ? t("finance.calcHint", { qty: f.number(q, 3), rate: f.number(r, 2) }) : undefined}>
        <Input
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          required
          readOnly={calculated}
          value={calculated ? String(Math.round(q * r * 100) / 100) : manual}
          onChange={(e) => setManual(e.target.value)}
          className={`text-xl font-semibold sm:text-xl ${calculated ? "bg-stone-50" : ""}`}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-stone-700">{t(expense ? "money.paidFrom" : "money.gotIn")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["cash", "bank"] as const).map((a) => (
            <label key={a} className={`${tile} px-3 py-2.5`}>
              <input type="radio" name="account" value={a} defaultChecked={(record?.account ?? "cash") === a} className="absolute inset-0 cursor-pointer opacity-0" />
              {t(`cash.accountName.${a}`)}
            </label>
          ))}
        </div>
      </fieldset>

      {/* A wrong field in here must be visible for the browser to point at it. */}
      <details open={Boolean(record)} onInvalidCapture={(e) => { e.currentTarget.open = true; }} className="rounded-lg border border-stone-200 px-3">
        <summary className="cursor-pointer py-3 text-sm font-medium text-emerald-700">{t("money.more")}</summary>
        <div className="grid gap-4 pb-4">
          <Field label={t("common.date")}>
            <DateInput name="txn_date" defaultValue={record?.txn_date ?? today} max={today} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("money.quantity")}>
              <Input name="quantity" type="number" min="0.001" step="0.001" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
            </Field>
            <Field label={t("finance.rate", { cur: currency })}>
              <Input name="unit_price" type="number" min="0" step="0.01" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
            </Field>
          </div>
          {modules.length > 1 ? (
            <Field label={t("money.whichPart")} hint={t("money.whichPartHint")}>
              <Select name="module" defaultValue={record?.module ?? (modules.length === 2 ? modules.find((m) => m.value !== "general")?.value : "general")} options={modules} />
            </Field>
          ) : (
            <input type="hidden" name="module" value={record?.module ?? modules[0]?.value ?? "general"} />
          )}
          <Field label={t("cash.note")}>
            <Input name="description" defaultValue={record?.description ?? ""} />
          </Field>
        </div>
      </details>
    </>
  );
}
