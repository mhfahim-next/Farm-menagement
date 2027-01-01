"use client";

import { useRouter } from "next/navigation";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui";
import { announceNavigation } from "./nav-progress";

/** Pick a day (or month) and the page opens on it, no extra button. `base` ends with "day=" or "month=". */
export function PeriodPicker({ mode, value, max, base, label, scroll }: { mode: "day" | "month"; value: string; max: string; base: string; label: string; /** false: the page stays where it is. */ scroll?: boolean }) {
  const router = useRouter();
  const go = (next: string) => {
    if (!next || next === value || next > max) return;
    announceNavigation();
    router.push(base + next, { scroll });
  };
  if (mode === "month")
    return (
      <span className="block w-44">
        <Input key={value} type="month" defaultValue={value} max={max} aria-label={label} onChange={(e) => /^20\d{2}-\d{2}$/.test(e.target.value) && go(e.target.value)} data-testid="pick-month" />
      </span>
    );
  return (
    <span className="block w-40">
      <DateInput key={value} defaultValue={value} max={max} onChange={go} data-testid="pick-day" />
    </span>
  );
}
