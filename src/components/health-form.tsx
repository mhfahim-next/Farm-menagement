"use client";

import { useState } from "react";
import { nextDue } from "@/lib/health";
import type { ItemUnit } from "@/lib/trade";
import type { ActionState, HealthRecord, HealthRecordType } from "@/lib/types";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";
import { Field, Input, Select } from "./ui";
import { DateInput } from "@/components/date-input";

/** Medicine and vaccines in the stock that can be taken for a record. */
export type HealthStockItem = { id: string; name: string; unit: ItemUnit; on_hand: number };
export type PickerAnimal = { id: string; label: string; milking: boolean };

function AnimalPicker({ animals, onCount }: { animals: PickerAnimal[]; onCount: (n: number) => void }) {
  const { t } = useI18n();
  const [selected, setChosen] = useState<Set<string>>(new Set());
  const setSelected = (next: Set<string>) => {
    setChosen(next);
    onCount(next.size);
  };
  const set = (ids: string[]) => setSelected(new Set(ids));
  const chip = "rounded border border-stone-300 px-2 py-1 hover:bg-stone-50";

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium text-stone-700">
        {t("health.animals")}{" "}
        <span className="font-normal text-stone-500">{t("health.selectedCount", { n: selected.size })}</span>
      </legend>
      <div className="flex flex-wrap gap-2 text-xs">
        <button type="button" className={chip} onClick={() => set(animals.map((a) => a.id))}>
          {t("health.selectAll")}
        </button>
        <button type="button" className={chip} onClick={() => set(animals.filter((a) => a.milking).map((a) => a.id))}>
          {t("health.cowsOnly")}
        </button>
        <button type="button" className={chip} onClick={() => set([])}>
          {t("health.clear")}
        </button>
      </div>
      <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-stone-200 p-2">
        {animals.map((a) => (
          <label key={a.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-stone-50">
            <input
              type="checkbox"
              name="cattle_id"
              value={a.id}
              checked={selected.has(a.id)}
              onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(a.id);
                else next.delete(a.id);
                setSelected(next);
              }}
              className="accent-emerald-700"
            />
            <span className="truncate">{a.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Record a vaccine / pesticide / treatment. Pass `animals` for the herd-wide
 * picker, or `cattleId` to record for a single animal.
 */
export function HealthForm({
  action,
  today,
  currency,
  animals,
  cattleId,
  record,
  successHref,
  defaultType,
  stock,
  expense = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  today: string;
  currency: string;
  animals?: PickerAnimal[];
  cattleId?: string;
  /** Edit mode: an existing record to change. */
  record?: HealthRecord;
  /** Where to go after a successful save. */
  successHref?: string;
  /** New record: start with this type, and quick picks of only this type. */
  defaultType?: HealthRecordType;
  /** Stock items to take the medicine from (left out for people without access to the stock). */
  stock?: HealthStockItem[];
  /** Written as an expense: the cost is a must, and what a cost doesn't need waits under "More". */
  expense?: boolean;
}) {
  const { t, f, options } = useI18n();
  const presets = options("health_preset").filter((p) => expense || !defaultType || !p.meta.record_type || p.meta.record_type === defaultType);
  const [type, setType] = useState<HealthRecordType>(record?.record_type ?? defaultType ?? "vaccination");
  const [product, setProduct] = useState(record ? (record.product ?? record.description) : "");
  const [interval, setInterval] = useState(record?.interval_days ? String(record.interval_days) : "");
  const [date, setDate] = useState(record?.record_date ?? today);

  const [stockId, setStockId] = useState(record?.stock_item_id ?? "");
  const fromStock = stock?.find((s) => s.id === stockId);

  const [count, setCount] = useState(0);
  const [cost, setCost] = useState(record?.cost != null ? String(record.cost) : "");

  const due = nextDue(date, Number(interval) || null);

  function applyPreset(id: string) {
    const p = presets.find((x) => x.value === id);
    if (!p) return;
    if (p.meta.record_type) setType(p.meta.record_type as HealthRecordType);
    setProduct(p.meta.product ?? p.label);
    setInterval(p.meta.interval_days && p.meta.interval_days > 0 ? String(p.meta.interval_days) : "");
  }

  const costNeeded = expense && !fromStock;
  const quickPick = !record && (
    <Field label={t("health.quickPick")}>
        <select
          defaultValue=""
          onChange={(ev) => applyPreset(ev.target.value)}
          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">{t("health.quickPickPlaceholder")}</option>
          {presets.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
  );
  const costField = (
    <Field
      label={t("health.costPerAnimal", { cur: currency })}
      hint={fromStock ? t("health.stockCostHint") : expense && count > 1 && Number(cost) > 0 ? t("money.forAll", { n: f.number(count), each: f.money(Number(cost), currency), total: f.money(Math.round(count * Number(cost) * 100) / 100, currency) }) : undefined}
    >
      <Input name="cost" type="number" min={costNeeded ? "0.01" : "0"} step="0.01" inputMode="decimal" required={costNeeded} value={cost} onChange={(ev) => setCost(ev.target.value)} />
    </Field>
  );
  const repeat = (
      <Field
        label={t("health.repeatEvery")}
        hint={due ? t("health.nextDueOn", { date: f.date(due) }) : t("health.oneTimeHint")}
      >
        <Input name="interval_days" type="number" min="1" inputMode="numeric" value={interval} onChange={(ev) => setInterval(ev.target.value)} />
      </Field>
  );
  const details = (
    <>
        <Field label={t("health.dose")}>
          <Input name="dose" defaultValue={record?.dose ?? ""} placeholder={t("health.dosePlaceholder")} />
        </Field>
        <Field label={t("health.batch")}>
          <Input name="batch_number" defaultValue={record?.batch_number ?? ""} />
        </Field>
        <Field label={t("health.givenBy")}>
          <Input name="vet_name" defaultValue={record?.vet_name ?? ""} />
        </Field>
    </>
  );
  const withdrawal = (type === "treatment" || type === "parasite_control") && (
    <Field label={t("health.withdrawalUntil")} hint={t("health.withdrawalHint")}>
      <DateInput name="withdrawal_until" defaultValue={record?.withdrawal_until ?? ""} />
    </Field>
  );
  const note = (
      <Field label={t("common.notes")}>
        <Input name="description" defaultValue={record && record.description !== (record.product ?? "") ? record.description : ""} placeholder={t("health.notesPlaceholder")} />
      </Field>
  );

  return (
    <ActionForm action={action} submitLabel={record ? t("cattle.saveChanges") : t(expense ? "common.save" : "health.submit")} className="grid gap-4" fullWidthSubmit={expense} successHref={successHref}>
      {cattleId && <input type="hidden" name="cattle_id" value={cattleId} />}
      {record && <input type="hidden" name="id" value={record.id} />}
      {animals && <AnimalPicker animals={animals} onCount={setCount} />}

      {quickPick}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("common.type")}>
          <Select
            name="record_type"
            value={type}
            onChange={(ev) => setType(ev.target.value as HealthRecordType)}
            options={options("health_type")}
          />
        </Field>
        <Field label={t("health.dateGiven")}>
          <DateInput name="record_date" value={date} max={today} onChange={setDate} required />
        </Field>
      </div>

      <Field label={t("health.product")}>
        <Input name="product" value={product} onChange={(ev) => setProduct(ev.target.value)} placeholder={t(expense ? "money.treatPlaceholder" : "health.productPlaceholder")} required />
      </Field>

      {stock && stock.length > 0 && (
        <div className="grid grid-cols-2 gap-3" data-testid="health-stock">
          <Field label={t("health.fromStock")} hint={fromStock ? t("stock.inStock", { n: `${f.number(fromStock.on_hand, 2)} ${t(`stock.unit.${fromStock.unit}`)}` }) : undefined}>
            <Select
              name="stock_item_id"
              value={stockId}
              onChange={(ev) => {
                setStockId(ev.target.value);
                const item = stock.find((s) => s.id === ev.target.value);
                if (item && product.trim() === "") setProduct(item.name);
              }}
              options={[{ value: "", label: t("health.notFromStock") }, ...stock.map((s) => ({ value: s.id, label: s.name }))]}
            />
          </Field>
          {fromStock && (
            <Field label={t(record || cattleId ? "health.stockQty" : "health.stockQtyEach", { unit: t(`stock.unit.${fromStock.unit}`) })}>
              <Input name="stock_qty" type="number" min="0.001" step="0.001" inputMode="decimal" required defaultValue={record?.stock_qty ? Number(record.stock_qty) : ""} />
            </Field>
          )}
        </div>
      )}

      {expense ? (
        <>
          {costField}
          {/* Stays in sight: milk or meat must not be sold before this day. */}
          {withdrawal}
          <details onInvalidCapture={(e) => { e.currentTarget.open = true; }} className="rounded-lg border border-stone-200 px-3">
            <summary className="cursor-pointer py-3 text-sm font-medium text-emerald-700">{t("money.moreHealth")}</summary>
            <div className="grid gap-4 pb-4">
              {repeat}
              <div className="grid grid-cols-2 gap-3">{details}</div>
              {note}
            </div>
          </details>
        </>
      ) : (
        <>
          {repeat}
          <div className="grid grid-cols-2 gap-3">
            {details}
            {costField}
          </div>
          {withdrawal}
          {note}
        </>
      )}
    </ActionForm>
  );
}
