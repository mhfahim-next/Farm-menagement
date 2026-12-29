import "server-only";
import { deleteCashEntry } from "@/app/(app)/dashboard/finance/cash/actions";
import { CashSheet } from "@/components/cash-sheet";
import { ConfirmForm } from "@/components/confirm-form";
import { ButtonLink, Card, EmptyState, Table, Td } from "@/components/ui";
import { MANAGERS, STAFF, type FarmContext } from "@/lib/auth";
import { ACCOUNTS, cashLines, cashSheet, cashStart, type CashLine } from "@/lib/cash";
import type { Period } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";

/** Money in hand for the day or month on the income & expense page: at the start, in, out, at the end. */
export async function CashSection({ ctx, period }: { ctx: FarmContext; period: Period }) {
  const { farm, role } = ctx;
  const { t, f, o } = await getI18n();
  const start = await cashStart(ctx);
  // The database update hasn't been run yet.
  if (start === undefined) return null;
  const staff = STAFF.includes(role);
  if (!start) {
    if (!staff) return null;
    return (
      <Card className="mt-6 print:hidden" title={t("cash.title")} description={t("cash.intro")}>
        <ButtonLink href="/dashboard/finance/cash" data-testid="cash-setup">{t("cash.startButton")}</ButtonLink>
      </Card>
    );
  }
  if (period.to < start.start_date) {
    return <p className="mt-6 text-sm text-stone-500" data-testid="cash-before">{t("cash.before", { date: f.date(start.start_date) })}</p>;
  }

  const from = period.from < start.start_date ? start.start_date : period.from;
  const now = today();
  const to = period.to < now ? period.to : now;
  const [days, lines] = await Promise.all([cashSheet(ctx, from, to), period.mode === "day" ? cashLines(ctx, from, period.to) : []]);
  if (days.length === 0) return null;
  const last = days[days.length - 1];
  const sum = (k: "cash_in" | "cash_out" | "bank_in" | "bank_out") => days.reduce((n, d) => n + d[k], 0);
  const money = (n: number) => (n < 0 ? `−${f.money(-n, farm.currency)}` : f.money(n, farm.currency));
  const num = "text-right tabular-nums";
  const right = (label: string) => <span className="block text-right">{label}</span>;
  const daily = period.mode === "day";
  const what = (l: CashLine) =>
    l.source === "manual" ? o("finance_category", l.category ?? "") : l.source === "sale" ? `${t("cash.source.sale")} · ${t(`sales.productName.${l.category as "milk"}`)}` : t(`cash.source.${l.source}`);

  return (
    <Card
      className="mt-6"
      title={t("cash.title")}
      description={t("cash.sectionDesc")}
      action={
          <span className="flex flex-wrap gap-2 print:hidden">
            <ButtonLink href={`/dashboard/finance/sheet?month=${period.value.slice(0, 7)}`} variant="secondary" data-testid="cash-sheet">{t("cash.sheet")}</ButtonLink>
            {staff && <ButtonLink href="/dashboard/finance/cash" variant="secondary" data-testid="cash-open">{t("cash.open")}</ButtonLink>}
          </span>
      }
    >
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
      <p className="mb-4 text-sm text-stone-600" data-testid="cash-dues">
        {t("cash.receivable")}: <span className="font-semibold tabular-nums text-stone-900">{money(last.receivable)}</span> · {t("cash.payable")}: <span className="font-semibold tabular-nums text-stone-900">{money(last.payable)}</span>
      </p>
      {(last.cash_close < 0 || last.bank_close < 0) && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 print:hidden">{t("cash.negative")}</p>}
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
    </Card>
  );
}
