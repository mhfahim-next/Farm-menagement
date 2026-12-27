"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { announceNavigation } from "./nav-progress";
import { Select } from "./ui";
import { DateInput } from "@/components/date-input";

/**
 * A date or choice field of a sheet form that also decides which day's data the
 * page shows. It is a real form field (so what you see is what gets saved) and
 * changing it reloads the page for that day or session straight away; there is
 * no separate "Load" button to forget. Until that day's data arrives the form
 * can't be typed in: it is about to be replaced, and the typing would be lost.
 */
export function AutoLoad({
  name,
  param,
  defaultValue,
  max,
  options,
  className,
}: {
  /** Form field name sent to the server action. */
  name: string;
  /** Query-string key the page reads (e.g. "date", "session"). */
  param: string;
  defaultValue: string;
  max?: string;
  /** Given for a choice list; otherwise the field is a date. */
  options?: { value: string; label: string }[];
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [loading, startLoading] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form || !loading) return;
    form.inert = true;
    form.classList.add("opacity-60");
    return () => {
      form.inert = false;
      form.classList.remove("opacity-60");
    };
  }, [loading]);

  const go = (value: string) => {
    if (!value) return;
    const next = new URLSearchParams(search.toString());
    next.set(param, value);
    const href = `${pathname}?${next.toString()}`;
    announceNavigation(href);
    startLoading(() => router.replace(href, { scroll: false }));
  };

  return (
    <div ref={ref}>
      {options ? (
        <Select name={name} defaultValue={defaultValue} options={options} className={className} onChange={(e) => go(e.target.value)} />
      ) : (
        <DateInput name={name} defaultValue={defaultValue} max={max} required className={className} onChange={go} />
      )}
    </div>
  );
}
