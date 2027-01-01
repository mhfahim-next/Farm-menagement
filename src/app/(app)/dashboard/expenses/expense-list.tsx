import { LinkTabs } from "@/components/link-tabs";
import { PeriodPicker } from "@/components/period-picker";
import { DeleteIcon, EditIcon } from "@/components/row-icons";
import { Card, EmptyState } from "@/components/ui";
import { categoryIcon, EXPENSES, expenseEditHref, type LedgerRow, type LedgerSource } from "@/lib/finance";
import { today } from "@/lib/format";
import type { I18n } from "@/lib/i18n/core";
import type { ActionState } from "@/lib/types";
import { deleteBreedingEvent } from "../breeding/actions";
import { deleteFlockHealth } from "../flock-health/actions";
import { deleteHealth } from "../health/actions";
import { deleteMove } from "../inventory/actions";
import { deleteStaffPayment } from "../staff/actions";
import { deleteTransaction } from "../finance/actions";

const SHOWN = 15;

/** What is still owed for a purchase, and to whom. */
export type ExpenseDue = { supplier: string | null; left: number };

/**
 * One day (`day`) or the last 30 days like a page of the cash book: what, how much, what was paid
 * and what is still owed, with icons to correct or delete it.
 */
export function ExpenseList({ rows, day, dues, animals, currency, writer, manager, i18n }: { rows: LedgerRow[]; day: string | null; dues: Map<string, ExpenseDue>; animals: Map<string, string>; currency: string; writer: boolean; manager: boolean; i18n: I18n }) {
  const { t, f, o } = i18n;
  // Each kind is deleted where it is kept, so stock, records and dues follow.
  const remove: Partial<Record<LedgerSource, { action: (s: ActionState, d: FormData) => Promise<ActionState>; confirm: string }>> = {
    manual: { action: deleteTransaction, confirm: t("money.confirmDelete") },
    inventory: { action: deleteMove, confirm: t("stock.confirmDeleteMove") },
    health: { action: deleteHealth, confirm: t("health.confirmDelete") },
    flock_health: { action: deleteFlockHealth, confirm: t("flockHealth.confirmDelete") },
    breeding: { action: deleteBreedingEvent, confirm: t("breeding.confirmDelete") },
    salary: { action: deleteStaffPayment, confirm: t("staff.confirmDeletePayment") },
  };
  const money = (n: number) => f.money(n, currency);
  const dueOf = (x: LedgerRow) => (x.source === "inventory" ? dues.get(x.source_id) : undefined);
  const total = rows.reduce((s, x) => s + Number(x.amount), 0);
  const owed = rows.reduce((s, x) => s + (dueOf(x)?.left ?? 0), 0);
  const col = "hidden w-24 shrink-0 text-right text-sm tabular-nums lg:block";

  const line = (x: LedgerRow) => {
    const label = o("finance_category", x.category);
    const animal = x.source === "health" || x.source === "breeding" ? animals.get(x.ref_id ?? "") : undefined;
    const edit = writer ? expenseEditHref(x) : null;
    const due = dueOf(x);
    const left = due?.left ?? 0;
    const under = [x.description ? label : null, due?.supplier].filter(Boolean).join(" · ");
    const del = manager ? remove[x.source] : undefined;
    return (
      <li key={`${x.source}-${x.source_id}`} className="flex items-center gap-2.5 py-3 sm:gap-4">
        <span className="hidden w-24 shrink-0 text-sm text-stone-500 tabular-nums sm:block">{f.date(x.txn_date)}</span>
        <span aria-hidden className="text-xl">{categoryIcon(x.category)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-stone-900">{[x.description || label, animal].filter(Boolean).join(" · ")}</span>
          <span className="block truncate text-xs text-stone-500">
            <span className="sm:hidden">{f.date(x.txn_date)}{under ? " · " : ""}</span>
            {under}
          </span>
        </span>
        <span className="shrink-0 text-right font-semibold text-stone-900 tabular-nums sm:w-24">
          {money(Number(x.amount))}
          {left > 0 && <span className="block text-xs font-medium text-red-700 lg:hidden">{t("sup.owes", { amount: money(left) })}</span>}
        </span>
        <span className={`${col} text-stone-600`}>{money(Number(x.amount) - left)}</span>
        <span className={`${col} ${left > 0 ? "font-semibold text-red-700" : "text-stone-400"}`}>{left > 0 ? money(left) : "—"}</span>
        {writer && (
          <span className="flex shrink-0 justify-end gap-2 sm:w-24">
            {edit && <EditIcon href={edit} label={t("common.edit")} />}
            {del && <DeleteIcon action={del.action} id={x.source_id} label={t("common.delete")} confirm={del.confirm} />}
          </span>
        )}
      </li>
    );
  };

  return (
    <Card title={day ? t("money.dayExpenses", { date: f.date(day) }) : t("money.last30")}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <LinkTabs
          label={t("nav.expenses")}
          scroll={false}
          tabs={[
            { href: `${EXPENSES}?day=${day ?? today()}`, label: t("money.oneDay"), active: Boolean(day) },
            { href: EXPENSES, label: t("money.days30"), active: !day },
          ]}
        />
        {day && <PeriodPicker mode="day" value={day} max={today()} base={`${EXPENSES}?day=`} label={t("common.date")} scroll={false} />}
      </div>
      <dl className="mb-2 grid grid-cols-3 gap-2 text-center sm:gap-3" data-testid="expense-total">
        {[
          { label: t("money.totalSpent"), value: total, tone: "text-stone-900" },
          { label: t("money.paidPart"), value: total - owed, tone: "text-emerald-700" },
          { label: t("sales.due"), value: owed, tone: owed > 0 ? "text-red-700" : "text-stone-900" },
        ].map((x) => (
          <div key={x.label} className="min-w-0 rounded-lg bg-stone-50 px-1 py-2.5 sm:px-2">
            <dt className="text-xs text-stone-500">{x.label}</dt>
            <dd className={`mt-0.5 text-sm font-bold tabular-nums [overflow-wrap:anywhere] sm:text-lg ${x.tone}`}>{money(x.value)}</dd>
          </div>
        ))}
      </dl>
      {rows.length === 0 ? (
        <EmptyState title={t(day ? "money.noDayExpenses" : "money.noRecent")} />
      ) : (
        <>
          <div aria-hidden className="hidden gap-4 border-b border-stone-200 py-2 text-xs text-stone-500 lg:flex">
            <span className="flex-1" />
            <span className="w-24 text-right">{t("money.total")}</span>
            <span className="w-24 text-right">{t("money.paidPart")}</span>
            <span className="w-24 text-right">{t("sales.due")}</span>
            {writer && <span className="w-24" />}
          </div>
          <ul className="divide-y divide-stone-100" data-testid="expense-list">{rows.slice(0, SHOWN).map(line)}</ul>
          {rows.length > SHOWN && (
            <details className="border-t border-stone-100">
              <summary className="cursor-pointer py-3 text-sm font-medium text-emerald-700">{t("money.showMore", { n: f.number(rows.length - SHOWN) })}</summary>
              <ul className="divide-y divide-stone-100">{rows.slice(SHOWN).map(line)}</ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
