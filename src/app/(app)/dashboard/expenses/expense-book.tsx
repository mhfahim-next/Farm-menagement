"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { BreedingForm } from "@/components/breeding-form";
import { EntryFields, tile } from "@/components/entry-fields";
import { FormSlot } from "@/components/form-slot";
import { FlockHealthForm, type PickerFlock } from "@/components/flock-health-form";
import { HealthForm, type HealthStockItem, type PickerAnimal } from "@/components/health-form";
import { useI18n } from "@/components/i18n-provider";
import Link from "@/components/local-link";
import { StaffPayForm, type PayWorker } from "@/components/staff-pay-form";
import { Card, EmptyState } from "@/components/ui";
import { readReceipt, type Receipt, type ReceiptKind, type ReceiptNames } from "@/lib/expense-receipt";
import type { EntryChoice, ExpenseForm } from "@/lib/finance";
import type { ItemKind, ItemUnit } from "@/lib/trade";
import { logBreedingEvent } from "../breeding/actions";
import { recordFlockHealth } from "../flock-health/actions";
import { recordHealth } from "../health/actions";
import { addPurchase } from "../inventory/actions";
import { PurchaseForm, type PurchaseItem } from "../inventory/purchase-form";
import { addStaffPayment } from "../staff/actions";
import { addTransaction } from "../finance/actions";

const FEED: ItemKind[] = ["feed", "supplement"];
const MEDICINE: ItemKind[] = ["medicine", "vaccine"];

export type ExpenseChoice = EntryChoice & { form: ExpenseForm | null };
export type ExpenseBookData = {
  farmId: string;
  currency: string;
  today: string;
  modules: { value: string; label: string }[];
  items: (PurchaseItem & { kind: ItemKind })[];
  suppliers: { id: string; name: string; due: number }[];
  /** Missing when the farm doesn't keep them. */
  animals?: PickerAnimal[];
  flocks?: PickerFlock[];
  healthStock?: HealthStockItem[];
  breeding?: { cows: { id: string; label: string; species?: string }[]; checkDays: number; gestationDays: number };
  workers?: PayWorker[];
};

type Medicine = "buy" | "animals" | "flock";

/**
 * Every expense from one page: pick what it was for, and the form for exactly that opens below.
 * Feed, medicine, breeding and wages save where they always did (stock, records, pay account);
 * The receipt beside it fills in while typing and holds the save button; after a save a fresh form
 * of the same kind is ready for the next one.
 * "just the amount" writes a plain expense for people who don't keep those records.
 */
export function ExpenseBook({ choices, data, farmName }: { choices: ExpenseChoice[]; data: ExpenseBookData; farmName: string }) {
  const { t, f } = useI18n();
  const [picked, setPicked] = useState(choices[0]?.value ?? "");
  const [plain, setPlain] = useState(false);
  const [medicine, setMedicine] = useState<Medicine>("buy");
  const panel = useRef<HTMLDivElement>(null);
  const { farmId, currency, today, modules, items, suppliers, animals, flocks, healthStock, breeding, workers } = data;
  /** Counts the saves, so that each expense starts with an empty form. */
  const [turn, setTurn] = useState(0);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const onSaved = useCallback(() => setTurn((n) => n + 1), []);
  const slot = useMemo(() => ({ place, onSaved }), [place, onSaved]);
  const names = useMemo<ReceiptNames>(
    () =>
      Object.fromEntries([
        ...data.items.map((i) => [i.id, { name: i.name, unit: i.unit }]),
        ...[...(data.breeding?.cows ?? []), ...(data.animals ?? []), ...(data.flocks ?? [])].map((x) => [x.id, { name: x.label }]),
        ...(data.workers ?? []).map((w) => [w.id, { name: w.name }]),
      ]),
    [data],
  );
  const choice = choices.find((c) => c.value === picked);
  const form = plain ? null : (choice?.form ?? null);

  const kind: ReceiptKind = form === "feed" || (form === "medicine" && medicine === "buy") ? "stock" : form === "medicine" ? (medicine as "animals" | "flock") : (form ?? "plain");

  /** Copies the form to the receipt, once React has put the last change in it. */
  const read = useCallback(() => {
    setTimeout(() => {
      const el = panel.current?.querySelector("form");
      setReceipt(el ? readReceipt(kind, new FormData(el), names) : null);
    });
  }, [kind, names]);
  useEffect(read, [read, picked, turn]);

  function pick(value: string) {
    setPicked(value);
    setPlain(false);
    // On a phone the form is below the choices: bring the form into view.
    if (window.matchMedia("(max-width: 1023px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }

  const purchase = (kinds: ItemKind[], key: string) => (
    <PurchaseForm
      key={key}
      action={addPurchase}
      farmId={farmId}
      currency={currency}
      items={items.filter((i) => kinds.includes(i.kind))}
      suppliers={suppliers}
      today={today}
     
     
      newItem={{ kinds, modules }}
    />
  );

  const treatments = ["buy", ...(animals ? ["animals"] : []), ...(flocks ? ["flock"] : [])] as Medicine[];
  let body: ReactNode = null;
  let also: "stock" | "health" | "breeding" | "labour" | null = null;
  if (form === "feed") {
    body = purchase(FEED, "feed");
    also = "stock";
  } else if (form === "medicine") {
    also = medicine === "buy" ? "stock" : "health";
    body = (
      <div className="grid gap-4">
        {treatments.length > 1 && (
          <div className={`grid gap-2 ${treatments.length > 2 ? "grid-cols-3" : "grid-cols-2"}`} role="radiogroup" aria-label={choice?.label}>
            {treatments.map((x) => (
              <label key={x} className={`${tile} px-2 py-2.5`}>
                <input type="radio" name="medicine" checked={medicine === x} onChange={() => setMedicine(x)} className="absolute inset-0 cursor-pointer opacity-0" />
                {t(`money.med.${x}`)}
              </label>
            ))}
          </div>
        )}
        {medicine === "buy" && purchase(MEDICINE, "medicine")}
        {medicine === "animals" &&
          (animals?.length ? (
            <HealthForm action={recordHealth} today={today} currency={currency} animals={animals} stock={healthStock} defaultType="treatment" expense />
          ) : (
            <EmptyState title={t("health.noActiveTitle")}>{t("health.noActiveBody")}</EmptyState>
          ))}
        {medicine === "flock" &&
          (flocks?.length ? (
            <FlockHealthForm action={recordFlockHealth} today={today} currency={currency} flocks={flocks} expense />
          ) : (
            <EmptyState title={t("flockHealth.noFlocksTitle")}>{t("flockHealth.noFlocksBody")}</EmptyState>
          ))}
      </div>
    );
  } else if (form === "breeding") {
    also = "breeding";
    body = breeding?.cows.length ? (
      <BreedingForm
        action={logBreedingEvent}
        today={today}
        currency={currency}
        cows={breeding.cows}
        checkDays={breeding.checkDays}
        gestationDays={breeding.gestationDays}
        defaultType="insemination"
        expense
       
       
      />
    ) : (
      <EmptyState title={t("breeding.noCowsTitle")}>{t("breeding.noCowsBody")}</EmptyState>
    );
  } else if (form === "labour") {
    also = "labour";
    body = workers?.length ? (
      <StaffPayForm action={addStaffPayment} workers={workers} currency={currency} today={today} />
    ) : (
      <EmptyState title={t("money.noWorkers")}>
        <Link href="/dashboard/staff/new" className="font-medium text-emerald-700 underline">{t("money.addWorker")}</Link>
      </EmptyState>
    );
  } else if (choice) {
    body = (
      <ActionForm action={addTransaction} submitLabel={t("common.save")} fullWidthSubmit>
        <EntryFields type="expense" category={choice.value} choices={{ expense: { direct: [], guided: [] }, income: { direct: [], guided: [] } }} currency={currency} today={today} modules={modules} />
      </ActionForm>
    );
  }

  const money = (n: number) => f.money(n, currency);
  const row = (label: string, value: ReactNode) => (
    <div className="flex justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-stone-500">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-stone-900 [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );

  return (
    <div className="grid gap-4 lg:gap-6">
      <Card>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-stone-700">{t("money.whatExpense")}</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" data-testid="entry-categories">
            {choices.map((c) => (
              <label key={c.value} className={`${tile} flex min-h-20 flex-col items-center justify-center gap-1 px-1 py-2 leading-tight`}>
                <input type="radio" name="what" checked={picked === c.value} onChange={() => pick(c.value)} className="absolute inset-0 cursor-pointer opacity-0" />
                <span aria-hidden className="text-2xl leading-none">{c.icon}</span>
                <span className="[overflow-wrap:anywhere]">{c.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      {choice && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-6">
          <div ref={panel} className="scroll-mt-20" onInput={read} onChange={read} onClick={read} data-testid="expense-form">
            <Card>
              <FormSlot value={slot}>
                <div key={turn}>{body}</div>
              </FormSlot>
              {choice.form && (
                <button type="button" onClick={() => setPlain(!plain)} className="mt-3 min-h-10 text-left text-sm text-stone-600 underline" data-testid="just-amount">
                  {plain ? t("money.backToForm") : t(`money.only.${also === "stock" || also === "labour" ? also : "record"}`)}
                </button>
              )}
            </Card>
          </div>

          <Card className="lg:sticky lg:top-20">
            <div className="border-b border-dashed border-stone-300 pb-3 text-center">
              <p className="text-xs text-stone-500">{farmName}</p>
              <h2 className="font-semibold text-stone-900">{t("money.receipt")}</h2>
            </div>
            <dl className="divide-y divide-stone-100" data-testid="receipt">
              {row(t("finance.colCategory"), `${choice.icon} ${choice.label}`)}
              {receipt?.date && row(t("common.date"), f.date(receipt.date))}
              {receipt && receipt.lines.length > 0 && (
                <div className="py-2.5 text-sm">
                  <dt className="text-stone-500">{t("finance.colDescription")}</dt>
                  <dd className="mt-1 grid gap-1">
                    {receipt.lines.slice(0, 6).map((l, i) => (
                      <span key={i} className="flex justify-between gap-4 font-medium text-stone-900">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {l.name || "—"}
                          {l.qty ? ` · ${f.number(l.qty, 3)} ${l.unit ? t(`stock.unit.${l.unit as ItemUnit}`) : ""}` : ""}
                        </span>
                        {receipt.lines.length > 1 && l.amount !== undefined && <span className="shrink-0 tabular-nums">{money(l.amount)}</span>}
                      </span>
                    ))}
                    {receipt.lines.length > 6 && <span className="text-stone-500">{t("money.andMore", { n: f.number(receipt.lines.length - 6) })}</span>}
                  </dd>
                </div>
              )}
              {receipt && receipt.due > 0 && row(t("money.receiptDue"), <span className="text-amber-700">{money(receipt.due)}</span>)}
              {receipt && receipt.due < receipt.total && row(t("money.paidFrom"), t(`cash.accountName.${receipt.bank ? "bank" : "cash"}`))}
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-semibold text-stone-900">{t("money.total")}</dt>
                <dd className="text-2xl font-bold text-stone-900 tabular-nums">{money(receipt?.total ?? 0)}</dd>
              </div>
            </dl>
            {also && <p className="mb-3 text-sm text-emerald-800">✓ {t(`money.also.${also}`)}</p>}
            <div ref={setPlace} />
          </Card>
        </div>
      )}
    </div>
  );
}
