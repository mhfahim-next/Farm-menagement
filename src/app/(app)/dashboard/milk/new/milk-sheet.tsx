"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AutoLoad } from "@/components/auto-load";
import { useI18n } from "@/components/i18n-provider";
import { Field, Input, Table, Td } from "@/components/ui";
import { MILK_MAX_FAT, MILK_MAX_LITRES } from "@/lib/cattle";
import { milkSheetTotal, type SessionLitres } from "@/lib/milk";
import { saveMilkSession } from "../actions";

type Cow = { id: string; tag: string; name: string | null; litres: number | null; fat: number | null };

/** The milking sheet: litres per cow, with the total and Save kept in view at the bottom. */
export function MilkSheet({
  date,
  today,
  session,
  sessions,
  cows,
  others,
  offSheet,
  herd,
}: {
  date: string;
  today: string;
  session: string;
  sessions: { value: string; label: string }[];
  cows: Cow[];
  others: SessionLitres[];
  offSheet: number;
  /** The whole herd's litres of this milking, when written as one number. */
  herd: number | null;
}) {
  const { t, f } = useI18n();
  const [litres, setLitres] = useState<Record<string, string>>(() => Object.fromEntries(cows.map((c) => [c.id, String(c.litres ?? "")])));
  const total = milkSheetTotal({ typed: cows.map((c) => litres[c.id] ?? ""), session, others, offSheet, herd });
  const cowsOnly = milkSheetTotal({ typed: cows.map((c) => litres[c.id] ?? ""), session, others, offSheet }).litres;

  const l = (n: number) => t("common.litersShort", { n: f.number(n, 2) });
  const name = (v: string) => sessions.find((s) => s.value === v)?.label ?? v;
  // The day's milkings in their usual order, this one with what is typed now.
  const parts = [...others, { session, litres: total.litres }].sort(
    (a, b) => sessions.findIndex((s) => s.value === a.session) - sessions.findIndex((s) => s.value === b.session),
  );

  return (
    <ActionForm
      action={saveMilkSession}
      successHref="/dashboard/milk"
      submit={(pending) => (
        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 overflow-hidden rounded-b-xl border-t border-stone-200 bg-white sm:-mx-5 sm:-mb-5" data-testid="milk-total">
          {/* Room on the right for the floating assistant button (on phones it sits beside Save). */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-emerald-50 px-4 py-3 text-emerald-800 sm:pl-5 sm:pr-48 xl:pr-5">
            <div>
              <p className="text-sm">{session === "morning" ? t("milk.morningTotal") : session === "evening" ? t("milk.eveningTotal") : t("milk.sessionTotal", { session: name(session) })}</p>
              <p>
                <span className="text-2xl font-semibold tabular-nums">{l(total.litres)}</span>{" "}
                <span className="text-sm">{t("milk.cowsFilled", { done: f.number(total.filled), all: f.number(cows.length) })}</span>
              </p>
              {total.day !== null && (
                <p className="text-sm">
                  {parts.map((p) => `${name(p.session)} ${f.number(p.litres, 2)}`).join(" + ")} ={" "}
                  <span className="font-semibold">{t("milk.dayTotal", { l: l(total.day) })}</span>
                </p>
              )}
              {offSheet > 0 && <p className="text-xs">{t("milk.offSheet", { l: l(offSheet) })}</p>}
            </div>
            <SubmitButton pending={pending}>{t("milk.saveMilking")}</SubmitButton>
          </div>
          {total.morningMissing && <p className="bg-amber-50 py-2 pl-4 pr-20 text-sm text-amber-800 sm:pl-5">{t("milk.morningMissing")}</p>}
        </div>
      )}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("common.date")}>
          <AutoLoad name="record_date" param="date" defaultValue={date} max={today} />
        </Field>
        <Field label={t("milk.session")}>
          <AutoLoad name="session" param="session" defaultValue={session} options={sessions} />
        </Field>
      </div>
      {herd !== null && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{t("milk.herdRestHint", { l: l(herd) })}</p>}
      <Table head={[t("milk.colCow"), t("milk.colLitres"), t("milk.colFat")]}>
        {cows.map((c) => (
          <tr key={c.id}>
            <Td>
              <span className="font-medium">{c.tag}</span>
              {c.name && <span className="text-stone-500"> · {c.name}</span>}
            </Td>
            <Td>
              <Input
                name={`qty_${c.id}`}
                type="number"
                inputMode="decimal"
                min="0"
                max={MILK_MAX_LITRES}
                step="0.01"
                value={litres[c.id] ?? ""}
                onChange={(e) => setLitres((all) => ({ ...all, [c.id]: e.target.value }))}
                className="w-28 scroll-mb-48"
              />
            </Td>
            <Td>
              <Input
                name={`fat_${c.id}`}
                type="number"
                inputMode="decimal"
                min="0"
                max={MILK_MAX_FAT}
                step="0.01"
                defaultValue={c.fat ?? ""}
                className="w-24 scroll-mb-48"
              />
            </Td>
          </tr>
        ))}
        {herd !== null && (
          <tr data-testid="herd-rest">
            <Td className="text-stone-600">{t("milk.herdRest")}</Td>
            <Td className="font-semibold tabular-nums">{l(Math.max(0, Math.round((herd - cowsOnly) * 100) / 100))}</Td>
            <Td>{null}</Td>
          </tr>
        )}
      </Table>
    </ActionForm>
  );
}
