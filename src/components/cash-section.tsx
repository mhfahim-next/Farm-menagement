import "server-only";
import { deleteCashEntry } from "@/app/(app)/dashboard/finance/cash/actions";
import { CashSheet } from "@/components/cash-sheet";
import { ConfirmForm } from "@/components/confirm-form";
import { Fold } from "@/components/fold";
import Link from "@/components/local-link";
import { ButtonLink, Card, EmptyState, Table, Td } from "@/components/ui";
import { MANAGERS, STAFF, type FarmContext } from "@/lib/auth";
import { ACCOUNTS, cashLines, cashSheet, cashStart, movedBetween, type CashLine, type SheetDay } from "@/lib/cash";
import type { Period } from "@/lib/daily";
import { moneyFlow } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";

export type CashView =
  | { state: "none" }
  | { state: "setup" }
  | { state: "before"; date: string }
  | { state: "ready"; days: SheetDay[]; lines: CashLine[]; flow: NonNullable<ReturnType<typeof moneyFlow>> };

/** Money in hand for the day or month: at the start, in, out, at the end. */
export async function loadCash(ctx: FarmContext, period: Period): Promise<CashView> {
  const start = await cashStart(ctx);
  // undefined: the database update hasn't been run yet.
  if (start === undefined) return { state: "none" };
  if (!start) return { state: STAFF.includes(ctx.role) ? "setup" : "none" };
  if (period.to < start.start_date) return { state: "before", date: start.start_date };
  const from = period.from < start.start_date ? start.start_date : period.from;
  const now = today();
  const [days, lines, moved] = await Promise.all([
    cashSheet(ctx, from, period.to < now ? period.to : now),
    period.mode === "day" ? cashLines(ctx, from, period.to) : [],
    movedBetween(ctx, from, period.to),
  ]);
  const flow = moneyFlow(days, moved);
  return flow ? { state: "ready", days, lines, flow } : { state: "none" };
}

/** The first thing on the money page: how much the farm has now, and how it got there. */
export async function MoneyNow({ ctx, period, cash }: { ctx: FarmContext; period: Period; cash: CashView }) {
  const { t, f } = await getI18n();
  if (cash.state === "none") return null;
  if (cash.state === "setup") {
    return (
      <Card className="print:hidden" title={t("cash.title")} description={t("cash.intro")}>
        <ButtonLink href="/dashboard/finance/cash" data-testid="cash-setup">{t("cash.startButton")}</ButtonLink>
      </Card>
    );
  }
  if (cash.state === "before") return <p className="text-sm text-stone-500" data-testid="cash-before">{t("cash.before", { date: f.date(cash.date) })}</p>;

  const { flow, days } = cash;
  const last = days[days.length - 1];
  const daily = period.mode === "day";
  const current = period.to >= today();
  const money = (n: number) => (n < 0 ? `−${f.money(-n, ctx.farm.currency)}` : f.money(n, ctx.farm.currency));
  const line = "flex justify-between gap-3 py-1.5";
  const due = (label: string, value: number, href: string, testId: string) => (
    <Link href={href} data-testid={testId} className="block rounded-lg bg-stone-50 px-3 py-2 hover:bg-stone-100">
      <span className="block text-sm text-stone-600">{label}</span>
      <span className="block text-lg font-bold tabular-nums text-stone-900">{money(value)}</span>
    </Link>
  );

  return (
    <Card>
      <p className="text-sm text-stone-600">{t(current ? "money.now" : daily ? "money.thatDay" : "money.thatMonth")}</p>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${flow.close < 0 ? "text-red-600" : "text-stone-900"}`} data-testid="money-now">{money(flow.close)}</p>
      <p className="mt-1 text-sm text-stone-600">
        {t("cash.accountName.cash")} <span className="font-semibold tabular-nums">{money(last.cash_close)}</span> · {t("cash.accountName.bank")} <span className="font-semibold tabular-nums">{money(last.bank_close)}</span>
      </p>
      <dl className="mt-3 divide-y divide-stone-100 border-t border-stone-200 tabular-nums" data-testid="money-flow">
        <div className={line}>
          <dt className="text-stone-700">{t(daily ? "money.morning" : "cash.openingMonth")}</dt>
          <dd className="font-medium">{money(flow.open)}</dd>
        </div>
        <div className={`${line} text-emerald-700`}>
          <dt>{t("cash.came")}</dt>
          <dd className="font-medium">+ {money(flow.came)}</dd>
        </div>
        <div className={`${line} text-red-600`}>
          <dt>{t("cash.went")}</dt>
          <dd className="font-medium">− {money(flow.went)}</dd>
        </div>
      </dl>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {due(t("money.owedToMe"), last.receivable, "/dashboard/buyers", "owed-to-me")}
        {due(t("money.iOwe"), last.payable, "/dashboard/suppliers", "i-owe")}
      </div>
      {(last.cash_close < 0 || last.bank_close < 0) && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 print:hidden">{t("cash.negative")}</p>}
    </Card>
  );
}

/** Cash and bank apart, with every entry of the day or every day of the month. */
export async function CashDetails({ ctx, period, cash }: { ctx: FarmContext; period: Period; cash: CashView }) {
  if (cash.state !== "ready") return null;
  const { farm, role } = ctx;
  const { t, f, o } = await getI18n();
  const { days, lines } = cash;
  const last = days[days.length - 1];
  const sum = (k: "cash_in" | "cash_out" | "bank_in" | "bank_out") => days.reduce((n, d) => n + d[k], 0);
  const money = (n: number) => (n < 0 ? `−${f.money(-n, farm.currency)}` : f.money(n, farm.currency));
  const num = "text-right tabular-nums";
  const right = (label: string) => <span className="block text-right">{label}</span>;
  const daily = period.mode === "day";
  const what = (l: CashLine) =>
    l.source === "manual" ? o("finance_category", l.category ?? "") : l.source === "sale" ? `${t("cash.source.sale")} · ${t(`sales.productName.${l.category as "milk"}`)}` : t(`cash.source.${l.source}`);

  return (
    <Fold title={t("money.cashDetails")} hint={t("money.cashDetailsHint")} testId="fold-cash">
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <ButtonLink href={`/dashboard/finance/sheet?month=${period.value.slice(0, 7)}`} variant="secondary" data-testid="cash-sheet">{t("cash.sheet")}</ButtonLink>
        {STAFF.includes(role) && <ButtonLink href="/dashboard/finance/cash" variant="secondary" data-testid="cash-open">{t("cash.open")}</ButtonLink>}
      </div>
      {ACCOUNTS.map((a) => (
        <div key={a} className="mb-4" data-testid={`totals-${a}`}>
          <p className="mb-1.5 text-sm font-semibold text-stone-700">{t(`cash.accountName.${a}`)}</p>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4" data-testid={a === "cash" ? "cash-totals" : undefined}>
            {(
              [
                [t(daily ? "cash.opening" : "cash.openingMonth"), money(days[0][`${a}_open`]), "text-stone-900"],
                [t("cash.came"), money(sum(`${a}_in`)), "text-emerald-700"],
                [t("cash.went"), money(sum(`${a}_out`)), "text-red-600"],
                [t(daily ? "cash.closing" : "cash.closingMonth"), money(last[`${a}_close`]), last[`${a}_close`] < 0 ? "text-red-600" : "text-stone-900"],
              ] as const
            ).map(([label, value, tone]) => (
              <div key={label} className="rounded-lg bg-stone-50 px-3 py-2">
                <dt className="text-sm text-stone-500">{label}</dt>
                <dd className={`text-xl font-bold tabular-nums ${tone}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
      {!daily ? (
        <CashSheet rows={days.filter((d) => d.cash_in || d.cash_out || d.bank_in || d.bank_out || d === last)} currency={farm.currency} />
      ) : lines.length === 0 ? (
        <EmptyState title={t("cash.noneDay")} />
      ) : (
        <Table head={[t("cash.what"), t("finance.colDescription"), t("cash.account"), right(t("cash.came")), right(t("cash.went")), ""]}>
          {lines.map((l) => (
            <tr key={`${l.source}-${l.source_id}`}>
              <Td>{what(l)}</Td>
              <Td>{l.description ?? "—"}</Td>
              <Td>{t(`cash.accountName.${l.account}`)}</Td>
              <Td className={`${num} text-emerald-700`}>{Number(l.amount) > 0 ? money(Number(l.amount)) : "—"}</Td>
              <Td className={`${num} text-red-600`}>{Number(l.amount) < 0 ? money(-Number(l.amount)) : "—"}</Td>
              <Td className="text-right print:hidden">
                {/^(cash|bank)_/.test(l.source) && MANAGERS.includes(role) && <ConfirmForm action={deleteCashEntry} fields={{ id: l.source_id }} confirm={t("cash.confirmDelete")} label={t("common.delete")} variant="ghost" />}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Fold>
  );
}
