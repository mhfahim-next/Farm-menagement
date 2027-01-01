"use client";

import { useRef, useState } from "react";
import type { ActionState, BreedingEvent } from "@/lib/types";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";
import { Field, Input, Select, Textarea } from "./ui";
import { DateInput } from "@/components/date-input";


export function BreedingForm({
  action,
  today,
  currency,
  cows,
  cattleId,
  defaultType = "heat",
  checkDays,
  gestationDays,
  record,
  successHref,
  species,
  expense = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  today: string;
  currency: string;
  cows?: { id: string; label: string; species?: string }[];
  cattleId?: string;
  defaultType?: string;
  checkDays: number;
  gestationDays: number;
  /** Edit mode: an existing event to change (its type cannot be changed). */
  record?: BreedingEvent;
  /** Where to go after a successful save. */
  successHref?: string;
  /** Species of the animal (with cattleId); with a picker it follows the chosen animal. */
  species?: string;
  /** Written as an expense: only insemination has a cost, so the kind is not asked and the cost is a must. */
  expense?: boolean;
}) {
  const { t, options } = useI18n();
  const [type, setType] = useState(record?.event_type ?? defaultType);
  const [cowId, setCowId] = useState("");
  const timeInput = useRef<HTMLInputElement>(null);
  const animalSpecies = species ?? cows?.find((c) => c.id === cowId)?.species ?? "cattle";
  const small = animalSpecies === "goat" || animalSpecies === "sheep";
  // A newborn is the same species as its mother; usually a female non-milking type (heifer, female kid) by default.
  const calfTypes = options("cattle_category").filter((c) => (c.meta.species ?? "cattle") === animalSpecies);
  const youngFemale = calfTypes.filter((c) => c.meta.sex === "female" && !c.meta.milking);
  const defaultCalfType = (youngFemale.at(small ? -1 : 0) ?? calfTypes[0])?.value ?? "";
  // Goats and sheep are not dried off.
  const eventTypes = options("breeding_event").filter((o) => !small || o.value !== "dry_off" || o.value === record?.event_type);

  return (
    <ActionForm action={action} submitLabel={record ? t("cattle.saveChanges") : t(expense ? "common.save" : "breeding.submit")} className="grid gap-4" fullWidthSubmit={expense} successHref={successHref}>
      {record && <input type="hidden" name="id" value={record.id} />}
      {cattleId ? (
        <input type="hidden" name="cattle_id" value={cattleId} />
      ) : (
        <Field label={t("breeding.cow")}>
          <Select
            name="cattle_id"
            required
            value={cowId}
            onChange={(e) => setCowId(e.target.value)}
            options={[
              { value: "", label: t("breeding.chooseCowPlaceholder") },
              ...(cows ?? []).map((c) => ({ value: c.id, label: c.label })),
            ]}
          />
        </Field>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {expense ? (
          <input type="hidden" name="event_type" value={type} />
        ) : (
        <Field label={t("breeding.whatHappened")} className="sm:col-span-2">
          <Select
            name="event_type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            disabled={!!record}
            options={eventTypes}
          />
          {record && <input type="hidden" name="event_type" value={record.event_type} />}
        </Field>
        )}
        <Field label={t("common.date")}>
          <DateInput name="event_date" defaultValue={record?.event_date ?? today} max={today} required />
        </Field>
        <Field label={t("breeding.time")}>
          <span className="flex gap-2">
            <Input ref={timeInput} name="event_time" type="time" defaultValue={record?.event_time?.slice(0, 5) ?? ""} />
            <button
              type="button"
              className="shrink-0 rounded-lg border border-stone-300 px-3 text-sm text-stone-700 hover:bg-stone-50"
              onClick={() => {
                const d = new Date();
                if (timeInput.current) timeInput.current.value = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
              }}
            >
              {t("breeding.timeNow")}
            </button>
          </span>
        </Field>
      </div>

      {type === "heat" && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium text-stone-700">{t("breeding.signsSeen")}</legend>
          {options("heat_sign").map((s) => (
            <label key={s.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="heat_sign"
                value={s.value}
                defaultChecked={!!record?.heat_signs?.split(",").map((x) => x.trim()).includes(s.value)}
                className="accent-emerald-700"
              />
              {s.label}
            </label>
          ))}
        </fieldset>
      )}

      {type === "insemination" && (
        <>
          <Field label={t("breeding.bullSemen")}>
            <Input name="bull_or_semen" defaultValue={record?.bull_or_semen ?? ""} placeholder={t("breeding.bullSemenPlaceholder")} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("breeding.technician")}>
              <Input name="technician" defaultValue={record?.technician ?? ""} />
            </Field>
            <Field label={t("breeding.cost", { cur: currency })}>
              <Input name="cost" type="number" min={expense ? "0.01" : "0"} required={expense} step="0.01" inputMode="decimal" defaultValue={record?.cost ?? ""} />
            </Field>
          </div>
          {record ? (
            <Field label={t("breeding.expectedCalving")} hint={t("breeding.expectedCalvingHint")}>
              <DateInput name="expected_calving_date" defaultValue={record.expected_calving_date ?? ""} />
            </Field>
          ) : (
            <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">{t("breeding.aiHint", { days: checkDays, gestation: gestationDays })}</p>
          )}
        </>
      )}

      {type === "pregnancy_check" && (
        <>
          <Field label={t("breeding.result")}>
            <Select
              name="result"
              required
              defaultValue={record?.result ?? ""}
              options={[{ value: "", label: t("breeding.chooseResult") }, ...options("pregnancy_result")]}
            />
          </Field>
          <Field label={t("breeding.checkedBy")}>
            <Input name="technician" defaultValue={record?.technician ?? ""} placeholder={t("breeding.checkedByPlaceholder")} />
          </Field>
          <Field label={t("breeding.expectedCalving")} hint={t("breeding.checkCalvingHint")}>
            <DateInput name="expected_calving_date" defaultValue={record?.expected_calving_date ?? ""} />
          </Field>
        </>
      )}

      {type === "calving" && !record && (
        <fieldset className="grid gap-3 rounded-lg border border-stone-200 p-3">
          <legend className="px-1 text-sm font-medium text-stone-700">{t("breeding.calfLegend")}</legend>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("breeding.calfTag")} hint={t("breeding.calfTagHint")}>
              <Input name="calf_tag" />
            </Field>
            <Field label={t("breeding.calfType")}>
              <Select key={animalSpecies} name="calf_category" defaultValue={defaultCalfType} options={calfTypes} />
            </Field>
          </div>
          <Field label={t("breeding.calfName")}>
            <Input name="calf_name" />
          </Field>
        </fieldset>
      )}

      {type === "dry_off" && (
        <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">{t("breeding.dryOffHint")}</p>
      )}

      <Field label={t("common.notes")}>
        <Textarea name="notes" rows={2} defaultValue={record?.notes ?? ""} />
      </Field>
    </ActionForm>
  );
}
