"use client";

import { useState } from "react";
import { AccountField } from "@/components/account-field";
import { ActionForm } from "@/components/action-form";
import { DateInput } from "@/components/date-input";
import { useI18n } from "@/components/i18n-provider";
import { Field, Input, Select } from "@/components/ui";
import { ITEM_UNITS, NEW_ITEM, NEW_SUPPLIER, PAY_MODES, purchasePaid, type ItemKind, type ItemUnit, type PayMode } from "@/lib/trade";
import type { ActionState } from "@/lib/types";
import { ReceiptPhoto } from "./receipt-photo";

export type PurchaseItem = { id: string; name: string; unit: ItemUnit; on_hand: number };
type Line = { key: number; item: string; qty: string; rate: string; amount: string; expiry: string; name: string; unit: ItemUnit; kind: ItemKind; module: string };

export type SavedPurchase = {
  /** Cash or bank; missing while the database does not have it yet. */
  account?: string;
  id: string;
  item: string;
  date: string;
  qty: string;
  rate: string;
  amount: string;
  expiry: string;
  supplier: string;
  mode: PayMode;
  paid: string;
  due: string;
  notes: string;
  photo: { path: string; url: string | null } | null;
};

/** The line's total: worked out from quantity and price, or typed. */
function lineTotal(l: Line) {
  const calculated = l.qty !== "" && l.rate !== "" && Number(l.qty) > 0 && Number(l.rate) >= 0;
  if (calculated) return { total: Math.round(Number(l.qty) * Number(l.rate) * 100) / 100, calculated };
  return { total: l.amount !== "" && Number.isFinite(Number(l.amount)) ? Number(l.amount) : null, calculated };
}

/**
 * A purchase: one or more items from one supplier, how much was paid, and
 * (optional) when the rest is to be paid, expiry dates and a photo. With
 * `saved` it changes one entry that was already recorded.
 */
export function PurchaseForm({
  action,
  farmId,
  currency,
  items,
  suppliers,
  today,
  presetItem = "",
  presetSupplier = "",
  saved,
  successHref,
  newItem,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  farmId: string;
  currency: string;
  items: PurchaseItem[];
  suppliers: { id: string; name: string; due: number }[];
  today: string;
  presetItem?: string;
  presetSupplier?: string;
  saved?: SavedPurchase;
  /** Go here after saving; left out when the page stays open for the next one. */
  successHref?: string;
  /**
   * Written as an expense: an item that is not in the stock yet can be added on the spot
   * (as one of these kinds, for one of these parts of the farm), and the price is a must.
   */
  newItem?: { kinds: ItemKind[]; modules: { value: string; label: string }[] };
}) {
  const { t, f } = useI18n();
  const parts = newItem?.modules ?? [];
  const extra = { name: "", unit: "kg" as ItemUnit, kind: newItem?.kinds[0] ?? ("feed" as ItemKind), module: (parts.length === 2 ? parts.find((m) => m.value !== "general") : parts[0])?.value ?? "general" };
  const blank = (key: number, item = newItem && items.length === 0 ? NEW_ITEM : ""): Line => ({ key, item, qty: "", rate: "", amount: "", expiry: "", ...extra });
  const [lines, setLines] = useState<Line[]>([
    saved ? { key: 0, item: saved.item, qty: saved.qty, rate: saved.rate, amount: saved.amount, expiry: saved.expiry, ...extra } : blank(0, items.some((i) => i.id === presetItem) ? presetItem : undefined),
  ]);
  const [mode, setMode] = useState<PayMode>(saved?.mode ?? "full");
  const [paidText, setPaidText] = useState(saved?.paid ?? "");
  const [supplier, setSupplier] = useState(saved ? saved.supplier : suppliers.some((s) => s.id === presetSupplier) ? presetSupplier : "");
  const money = (n: number) => f.money(n, currency);
  const set = (key: number, change: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));

  const totals = lines.map(lineTotal);
  const priced = totals.filter((x) => x.total !== null);
  const total = priced.length ? Math.round(priced.reduce((s, x) => s + (x.total as number), 0) * 100) / 100 : null;
  const paid = total === null ? null : purchasePaid(mode, total, paidText === "" ? 0 : Number(paidText));
  const picked = suppliers.find((s) => s.id === supplier);

  return (
    <ActionForm action={action} submitLabel={t("common.save")} successHref={successHref} fullWidthSubmit={Boolean(newItem)}>
      {saved && <input type="hidden" name="id" value={saved.id} />}
      <input type="hidden" name="lines" value={JSON.stringify(lines.map((l, i) => ({ item: l.item, qty: l.qty, rate: l.rate, amount: totals[i].total ?? "", expiry: l.expiry, ...(l.item === NEW_ITEM ? { name: l.name, unit: l.unit, kind: l.kind, module: l.module } : {}) })))} />
      <Field label={t("common.date")}>
        <DateInput name="move_date" defaultValue={saved?.date ?? today} max={today} required />
      </Field>
      <Field
        label={mode === "full" ? t("sup.optional") : t("sup.needed")}
        hint={saved || !picked || picked.due === 0 ? undefined : picked.due > 0 ? t("sup.alreadyOwe", { amount: money(picked.due) }) : t("sup.hasAdvance", { amount: money(-picked.due) })}
      >
        <Select
          name="supplier_id"
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          required={mode !== "full"}
          options={[
            { value: "", label: mode === "full" ? t("sup.none") : t("sup.pick") },
            ...suppliers.map((s) => ({ value: s.id, label: s.name })),
            { value: NEW_SUPPLIER, label: t("sup.addNew") },
          ]}
        />
      </Field>
      {supplier === NEW_SUPPLIER && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("sup.name")}>
            <Input name="new_supplier" required maxLength={80} />
          </Field>
          <Field label={t("sales.phone")}>
            <Input name="new_supplier_phone" type="tel" inputMode="tel" maxLength={20} placeholder="01XXXXXXXXX" />
          </Field>
        </div>
      )}

      {lines.map((l, i) => {
        const { total: lt, calculated } = totals[i];
        const fresh = l.item === NEW_ITEM;
        const unit = fresh ? l.unit : items.find((x) => x.id === l.item)?.unit;
        const several = lines.length > 1;
        return (
          <fieldset key={l.key} className={several ? "grid gap-3 rounded-lg border border-stone-200 p-3" : "grid gap-3"} data-testid="purchase-line">
            {several && (
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-stone-700">{t("stock.lineN", { n: f.number(i + 1) })}</span>
                <button type="button" onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))} className="rounded px-2 py-1 text-red-700 hover:bg-red-50">
                  {t("stock.lineRemove")}
                </button>
              </div>
            )}
            <Field label={t("stock.colItem")}>
              <Select
                value={l.item}
                onChange={(e) => set(l.key, { item: e.target.value })}
                required
                options={[{ value: "", label: t("stock.pickItem") }, ...items.map((x) => ({ value: x.id, label: `${x.name} · ${f.number(x.on_hand, 2)} ${t(`stock.unit.${x.unit}`)}` })), ...(newItem ? [{ value: NEW_ITEM, label: t("money.newItem") }] : [])]}
              />
            </Field>
            {fresh && newItem && (
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-stone-50 p-3" data-testid="new-item">
                <Field label={t("stock.fieldName")}>
                  <Input required maxLength={80} value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} />
                </Field>
                <Field label={t("stock.fieldUnit")}>
                  <Select value={l.unit} onChange={(e) => set(l.key, { unit: e.target.value as ItemUnit })} options={ITEM_UNITS.map((u) => ({ value: u, label: t(`stock.unit.${u}`) }))} />
                </Field>
                {newItem.kinds.length > 1 && (
                  <Field label={t("stock.colKind")}>
                    <Select value={l.kind} onChange={(e) => set(l.key, { kind: e.target.value as ItemKind })} options={newItem.kinds.map((k) => ({ value: k, label: t(`stock.kind.${k}`) }))} />
                  </Field>
                )}
                {parts.length > 2 && (
                  <Field label={t("money.whichPart")}>
                    <Select value={l.module} onChange={(e) => set(l.key, { module: e.target.value })} options={parts} />
                  </Field>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label={unit ? t("stock.qtyIn", { unit: t(`stock.unit.${unit}`) }) : t("finance.quantity")}>
                <Input type="number" min="0.001" step="0.001" inputMode="decimal" required value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} />
              </Field>
              <Field label={t("finance.rate", { cur: currency })}>
                <Input type="number" min="0" step="0.01" inputMode="decimal" value={l.rate} onChange={(e) => set(l.key, { rate: e.target.value })} />
              </Field>
            </div>
            <Field label={t("stock.lineTotal", { cur: currency })} hint={calculated ? t("finance.calcHint", { qty: f.number(Number(l.qty), 3), rate: f.number(Number(l.rate), 2) }) : newItem ? undefined : t("stock.amountHint")}>
              <Input
                type="number"
                min={newItem ? "0.01" : "0"}
                step="0.01"
                inputMode="decimal"
                required={mode !== "full" || Boolean(newItem)}
                readOnly={calculated}
                value={calculated ? String(lt) : l.amount}
                onChange={(e) => set(l.key, { amount: e.target.value })}
                className={calculated ? "bg-stone-50 font-semibold" : undefined}
              />
            </Field>
            <details open={l.expiry !== "" || undefined}>
              <summary className="cursor-pointer text-sm font-medium text-emerald-700">{t("stock.expiryAdd")}</summary>
              <div className="mt-2">
                <Field label={t("stock.expiryOptional")} hint={t("stock.expiryHint")}>
                  <DateInput name={`expiry_${l.key}`} defaultValue={l.expiry} onChange={(v) => set(l.key, { expiry: v })} />
                </Field>
              </div>
            </details>
          </fieldset>
        );
      })}

      {!saved && (
        <button
          type="button"
          onClick={() => setLines((all) => [...all, blank(Math.max(...all.map((x) => x.key)) + 1)])}
          disabled={lines.length >= 20}
          className="rounded-lg border border-dashed border-stone-300 px-3 py-2.5 text-sm font-medium text-emerald-700 hover:bg-stone-50"
          data-testid="add-line"
        >
          + {t("stock.lineAdd")}
        </button>
      )}
      {lines.length > 1 && total !== null && (
        <p className="flex justify-between rounded-lg bg-stone-50 px-3 py-2 text-sm font-semibold" data-testid="purchase-total">
          <span>{t("stock.receiptTotal")}</span>
          <span className="tabular-nums">{money(total)}</span>
        </p>
      )}

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-stone-700">{t("sup.payHow")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {PAY_MODES.map((m) => (
            <label
              key={m}
              className={`cursor-pointer rounded-lg border px-2 py-2.5 text-center text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-emerald-600/40 ${
                mode === m ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-stone-300 text-stone-700"
              }`}
            >
              <input type="radio" name="pay_mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
              {t(`sup.mode.${m}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {mode === "part" && (
        <Field label={t("sup.paidNow", { cur: currency })}>
          <Input name="paid_amount" type="number" min="0" max={total ?? undefined} step="0.01" inputMode="decimal" required value={paidText} onChange={(e) => setPaidText(e.target.value)} />
        </Field>
      )}
      {mode !== "none" && (!saved || saved.account) && <AccountField defaultValue={saved?.account} />}
      {mode !== "full" && total !== null && (
        <p aria-live="polite" className={`rounded-lg px-3 py-2 text-sm ${paid === null ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`} data-testid="will-owe">
          {paid === null ? t("sup.tooMuch") : t("sup.willOwe", { amount: money(total - paid) })}
        </p>
      )}
      {mode !== "full" && (
        <Field label={t("sup.dueDate")} hint={t("sup.dueDateHint")}>
          <DateInput name="due_date" defaultValue={saved?.due ?? ""} />
        </Field>
      )}
      <ReceiptPhoto farmId={farmId} initial={saved?.photo} />
      <Field label={t("common.notes")}>
        <Input name="notes" maxLength={500} defaultValue={saved?.notes ?? ""} />
      </Field>
      {!newItem && <p className="text-xs text-stone-500">{t("stock.financeNote")}</p>}
    </ActionForm>
  );
}
