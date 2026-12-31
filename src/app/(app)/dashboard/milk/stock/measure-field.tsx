"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Field, Input } from "@/components/ui";

/** The litres measured, and at once how far that is from the books. */
export function MeasureField({ now }: { now: number }) {
  const { t, f } = useI18n();
  const [typed, setTyped] = useState("");
  const measured = typed.trim() === "" ? NaN : Number(typed);
  const diff = Math.round((measured - now) * 100) / 100;
  return (
    <div>
      <Field label={t("mstock.measured")}>
        <Input name="measured" type="number" inputMode="decimal" step="0.01" min="0" value={typed} onChange={(e) => setTyped(e.target.value)} required />
      </Field>
      <p aria-live="polite" data-testid="milk-diff" className={`mt-2 text-sm font-medium ${diff === 0 ? "text-emerald-700" : "text-amber-800"}`}>
        {measured >= 0 && t(diff === 0 ? "mstock.willSame" : diff > 0 ? "mstock.willMore" : "mstock.willLess", { n: f.number(Math.abs(diff), 2) })}
      </p>
    </div>
  );
}
