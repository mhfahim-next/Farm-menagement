import type { ReactNode } from "react";
import type { I18n } from "@/lib/i18n/core";
import Link from "./local-link";
import { ButtonLink } from "./ui";

export type DueRow = {
  id: string;
  name: string;
  /** Opens the person's account; the whole row leads there. */
  href: string;
  badges?: ReactNode;
  phone: string | null;
  /** Under the name, after the phone. */
  detail: string;
  /** Below zero: paid in advance. */
  due: number;
  /** The button for money given or received; left out when nothing is due. */
  action?: { href: string; label: string };
};

/** Buyers or suppliers, one per line: name, phone, what is due, call and pay. */
export function DueList({ rows, tone, money, t, testId }: { rows: DueRow[]; tone: string; money: (n: number) => string; t: I18n["t"]; testId: string }) {
  return (
    <ul className="divide-y divide-stone-100" data-testid={testId}>
      {rows.map((s) => {
        const call = t("sup.call", { name: s.name });
        return (
          <li key={s.id} className="relative -mx-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-2 py-3 hover:bg-stone-50 sm:flex-nowrap">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={s.href} className="font-medium text-stone-900 after:absolute after:inset-0">{s.name}</Link>
                {s.badges}
              </p>
              <p className="mt-0.5 text-sm text-stone-500">{[s.phone, s.detail].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="shrink-0 text-right">
              {s.due === 0 ? (
                <p className="text-sm text-stone-500">{t("sup.clear")}</p>
              ) : (
                <>
                  <p className={`font-semibold tabular-nums ${s.due > 0 ? tone : "text-emerald-700"}`}>{money(Math.abs(s.due))}</p>
                  <p className="text-xs text-stone-500">{t(s.due > 0 ? "sales.due" : "sales.advance")}</p>
                </>
              )}
            </div>
            <div className="relative z-10 flex w-full shrink-0 justify-end gap-2 empty:hidden sm:w-44 sm:empty:flex">
              {s.phone && (
                <a href={`tel:${s.phone}`} aria-label={call} title={call} className="grid size-10 place-items-center rounded-lg border border-stone-300 bg-white text-stone-800 hover:bg-stone-50">
                  <svg aria-hidden viewBox="0 0 24 24" className="size-[18px] fill-current">
                    <path d="M6.62,10.79C8.06,13.62 10.38,15.94 13.21,17.38L15.41,15.18C15.69,14.9 16.08,14.82 16.43,14.93C17.55,15.3 18.75,15.5 20,15.5A1,1 0 0,1 21,16.5V20A1,1 0 0,1 20,21A17,17 0 0,1 3,4A1,1 0 0,1 4,3H7.5A1,1 0 0,1 8.5,4C8.5,5.25 8.7,6.45 9.07,7.57C9.18,7.92 9.1,8.31 8.82,8.59L6.62,10.79Z" />
                  </svg>
                </a>
              )}
              {s.action && s.due > 0 && <ButtonLink href={s.action.href} variant="secondary">{s.action.label}</ButtonLink>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
