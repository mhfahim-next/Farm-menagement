"use client";

import { Button } from "@/components/ui";

/** Opens the browser's print dialog; "Save as PDF" is a destination there. */
export function PrintButton({ label, className, compact = false }: { label: string; className?: string; /** Only the icon on phones. */ compact?: boolean }) {
  return (
    <Button type="button" onClick={() => window.print()} className={className} data-testid="print">
      <span aria-hidden className={compact ? "sm:mr-2" : "mr-2"}>🖨</span>
      {compact ? <span className="max-sm:sr-only">{label}</span> : label}
    </Button>
  );
}
