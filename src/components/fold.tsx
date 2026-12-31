"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A long list folded under one line. Paper can't be tapped, so it opens for printing. */
export function Fold({ title, hint, children, testId }: { title: string; hint?: string; children: ReactNode; testId?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    let opened = false;
    const before = () => {
      if (!ref.current || ref.current.open) return;
      ref.current.open = opened = true;
    };
    const after = () => {
      if (ref.current && opened) ref.current.open = false;
      opened = false;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return (
    <details ref={ref} data-testid={testId} className="group min-w-0 rounded-xl border border-stone-200 bg-white px-4 shadow-sm sm:px-5">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-semibold text-stone-900">{title}</span>
          {hint && <span className="block text-sm text-stone-500">{hint}</span>}
        </span>
        <span aria-hidden className="shrink-0 text-xl text-stone-400 transition-transform group-open:rotate-90 print:hidden">›</span>
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}
