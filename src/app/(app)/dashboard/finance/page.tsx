import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ActionTiles, type ActionTile } from "@/components/action-tiles";
import { ClickRow } from "@/components/click-row";
import { CashDetails, loadCash, MoneyNow } from "@/components/cash-section";
import { Fold } from "@/components/fold";
import { PeriodBar } from "@/components/period-bar";
import { Badge, Card, EmptyState, PageHeader, Table, Td } from "@/components/ui";
import { requireRole, READERS, STAFF } from "@/lib/auth";
import { moneyByDay, periodOf } from "@/lib/daily";
import { ledgerHref, ledgerTotals, onCredit, type LedgerRow, type LedgerView } from "@/lib/finance";
import { today } from "@/lib/format";
import { farmModules } from "@/lib/modules";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("finance.meta") };
}

export default async function FinancePage({ searchParams }: PageProps<"/dashboard/finance">) {
  const ctx = await requireRole(READERS);
  const { supabase, farm, role } = ctx;
  const { t, f, o } = await getI18n();
  const sp = await searchParams;
  const period = periodOf(sp, today());

  // The section switch only exists on farms that run more than one part.
  const sections = farmModules(farm).filter((m) => m !== "general");
  const both = sections.length > 1;
  const view: LedgerView = both && sections.some((m) => m === sp.view) ? (sp.view as LedgerView) : "all";

  let query = supabase
    .from("finance_ledger")
    .select("*")
    .eq("farm_id", farm.id)
    .gte("txn_date", period.from)
    .lte("txn_date", period.to)
    .order("txn_date", { ascending: false });
  if (view !== "all") query = query.eq("module", view);
  // Sold or bought on credit counts as income or expense, but no money changed hands yet.
  let sales = supabase.from("sales").select("amount, paid_amount").eq("farm_id", farm.id).gte("sale_date", period.from).lte("sale_date", period.to);
  if (view !== "all") sales = sales.eq("module", view);
  const bought = supabase
    .from("inventory_moves")
    .select("total_cost, paid_amount")
    .eq("farm_id", farm.id)
    .eq("move_type", "purchase")
    .gte("move_date", period.from)
    .lte("move_date", period.to);
  const [{ data, error }, { data: saleRows, error: saleError }, { data: boughtRows, error: boughtError }, cash] = await Promise.all([
    query,
    sales,
    view === "all" ? bought : { data: [], error: null },
    loadCash(ctx, period),
  ]);
  const failed = error ?? saleError ?? boughtError;
  if (failed) throw new Error(failed.message);
  const rows = (data ?? []) as LedgerRow[];
  const soldOnCredit = onCredit((saleRows ?? []).map((s) => ({ total: s.amount, paid: s.paid_amount })));
  const boughtOnCredit = onCredit((boughtRows ?? []).map((m) => ({ total: m.total_cost, paid: m.paid_amount })));

  const { income, expense, byCategory } = ledgerTotals(rows);
  const money = (n: number) => f.money(n, farm.currency);
  const days = period.mode === "month" ? moneyByDay(rows) : [];
  const viewQs = view === "all" ? "" : `&view=${view}`;
  const num = "text-right tabular-nums";
  const right = (label: string) => <span className="block text-right">{label}</span>;
  // Goods returned to a supplier are a negative expense: money coming back.
  const amount = (n: number) => (n === 0 ? "—" : n < 0 ? `−${money(-n)}` : money(n));
  const totalRow = (cells: number) => (
    <tr className="font-semibold" data-testid="finance-total-row">
      <Td>{t("period.total")}</Td>
      {Array.from({ length: cells }, (_, i) => (
        <Td key={i}>{null}</Td>
      ))}
      <Td className={`${num} text-emerald-700`}>{amount(income)}</Td>
      <Td className={`${num} text-red-600`}>{amount(expense)}</Td>
      {period.mode === "month" && <Td className={`${num} ${income >= expense ? "text-emerald-700" : "text-red-600"}`}>{amount(income - expense)}</Td>}
    </tr>
  );
  const qs = (v: LedgerView) => `?${period.mode}=${period.value}${v === "all" ? "" : `&view=${v}`}`;
  const tabs: { v: LedgerView; label: string }[] = [
    { v: "all", label: t("finance.viewAll") },
    ...sections.map((m) => ({ v: m, label: m === "dairy" ? t("finance.viewCow") : m === "layer" ? t("finance.viewLayer") : o("txn_module", m) })),
  ];

  // Expenses, sales and dues are written on their own pages; here only what has no page of its own.
  const counted = cash.state === "ready" || cash.state === "before";
  const actions: ActionTile[] = [
    { href: "/dashboard/finance/new?type=income", icon: "💰", label: t("money.to.income"), tone: "green" },
    ...(counted
      ? ([
          { href: "/dashboard/finance/cash", icon: "🏠", label: t("money.to.owner"), tone: "plain" },
          { href: "/dashboard/finance/cash?kind=deposit", icon: "🏦", label: t("money.to.bank"), tone: "plain" },
          { href: "/dashboard/finance/cash#count", icon: "🧮", label: t("money.to.count"), tone: "plain" },
        ] as const)
      : []),
  ];
  const line = "flex justify-between gap-3 py-1.5";
  const profit = income - expense;

  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("finance.title")} description={t("finance.desc")} />
      </div>
      {STAFF.includes(role) && <ActionTiles label={t("money.actions")} tiles={actions} testId="money-actions" />}
      <PeriodBar path="/dashboard/finance" period={period} extra={view === "all" ? undefined : { view }} kind="finance" role={role} farmName={farm.name} title={both ? `${t("finance.title")} (${tabs.find((x) => x.v === view)?.label})` : t("finance.title")} />

      <div className="grid items-start gap-4 lg:grid-cols-2 print:grid-cols-2">
        {/* The money in hand is one sum for the whole farm, whichever part is chosen. */}
        <MoneyNow ctx={ctx} period={period} cash={cash} />

        <Card title={t(period.mode === "day" ? "money.profitDay" : "money.profitMonth")}>
          {both && (
            <div className="mb-3 print:hidden">
              <div role="tablist" aria-label={t("finance.viewLabel")} className="inline-flex flex-wrap rounded-lg border border-stone-300 p-0.5 text-sm">
                {tabs.map((x) => (
                  <Link
                    key={x.v}
                    href={qs(x.v)}
                    scroll={false}
                    role="tab"
                    aria-selected={view === x.v}
                    className={`rounded-md px-3 py-1.5 font-medium ${view === x.v ? "bg-emerald-700 text-white" : "text-stone-600 hover:bg-stone-100"}`}
                  >
                    {x.label}
                  </Link>
                ))}
              </div>
            </div>
          )}
          <dl className="divide-y divide-stone-100 tabular-nums" data-testid="finance-totals">
            <div className={line}>
              <dt className="text-stone-700">
                {t("money.income")}
                {soldOnCredit > 0 && <span className="block text-sm text-amber-800" data-testid="sold-on-credit">{t("money.ofWhichCredit", { amount: money(soldOnCredit) })}</span>}
              </dt>
              <dd className="font-medium text-emerald-700">{money(income)}</dd>
            </div>
            <div className={line}>
              <dt className="text-stone-700">
                {t("finance.expenses")}
                {boughtOnCredit > 0 && <span className="block text-sm text-amber-800">{t("money.ofWhichBought", { amount: money(boughtOnCredit) })}</span>}
              </dt>
              <dd className="font-medium text-red-600">− {money(expense)}</dd>
            </div>
            <div className={`${line} text-lg font-bold`}>
              <dt>{t(profit >= 0 ? "finance.profit" : "money.loss")}</dt>
              <dd className={profit >= 0 ? "text-emerald-700" : "text-red-600"} data-testid="finance-profit">{money(Math.abs(profit))}</dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-stone-500">{t("money.creditNote")}</p>
          {view !== "all" && <p className="mt-2 text-sm text-stone-500">{t("finance.viewNote")}</p>}
        </Card>
      </div>

      <div className="mt-4 grid gap-3">
        <Fold title={t("finance.breakdownTitle")} hint={t(period.mode === "day" ? "finance.breakdownDay" : "finance.breakdownDesc")} testId="fold-categories">
          {byCategory.length === 0 ? (
            <EmptyState title={t(period.mode === "day" ? "finance.noDay" : "finance.txnEmpty")} />
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {byCategory.map((c) => (
                <li key={`${c.txn_type}-${c.category}`} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-stone-700">{o("finance_category", c.category)}</span>
                  <span className={`shrink-0 font-medium tabular-nums ${c.txn_type === "income" ? "text-emerald-700" : "text-red-600"}`}>
                    {c.txn_type === "income" ? "+" : "−"}
                    {money(c.total)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Fold>
        {period.mode === "month" ? (
          <Fold title={t("sales.daysTitle")} hint={t("period.openDay")} testId="fold-list">
            {days.length === 0 ? (
              <EmptyState title={t("finance.txnEmpty")} />
            ) : (
              <Table head={[t("finance.colDate"), right(t("finance.income")), right(t("finance.expenses")), right(t("finance.profit"))]}>
                {days.map((d) => (
                  <ClickRow key={d.day} href={`/dashboard/finance?day=${d.day}${viewQs}`}>
                    <Td>
                      <Link href={`/dashboard/finance?day=${d.day}${viewQs}`} className="font-medium text-emerald-700 hover:underline">{f.date(d.day)}</Link>
                    </Td>
                    <Td className={`${num} text-emerald-700`}>{amount(d.income)}</Td>
                    <Td className={`${num} text-red-600`}>{amount(d.expense)}</Td>
                    <Td className={`${num} font-medium ${d.income >= d.expense ? "text-emerald-700" : "text-red-600"}`}>{amount(d.income - d.expense)}</Td>
                  </ClickRow>
                ))}
                {totalRow(0)}
              </Table>
            )}
          </Fold>
        ) : (
          <Fold title={`${t("finance.txnTitle")} (${f.number(rows.length)})`} hint={t("finance.txnDesc")} testId="fold-list">
            {rows.length === 0 ? (
              <EmptyState title={t("finance.noDay")} />
            ) : (
              <Table head={[t("finance.colCategory"), t("finance.colModule"), t("finance.colDescription"), right(t("finance.income")), right(t("finance.expenses"))]}>
                {rows.map((x) => {
                  const href = ledgerHref(x);
                  const cells = (
                    <>
                      <Td>{o("finance_category", x.category)}</Td>
                      <Td>
                        <Badge>{o("txn_module", x.module)}</Badge>
                      </Td>
                      <Td>
                        {x.description ?? "—"}
                        {x.quantity != null && x.unit_price != null && (
                          <span className="block text-xs text-stone-500">
                            {f.number(Number(x.quantity), 3)} × {money(Number(x.unit_price))}
                          </span>
                        )}
                        {x.source !== "manual" && (
                          <span className="mt-0.5 block">
                            <Badge tone="blue">{t(x.source === "inventory" && Number(x.amount) < 0 ? "finance.source.inventoryReturn" : `finance.source.${x.source}`)}</Badge>
                          </span>
                        )}
                      </Td>
                      <Td className={`${num} font-medium text-emerald-700`}>{x.txn_type === "income" ? amount(Number(x.amount)) : "—"}</Td>
                      <Td className={`${num} font-medium text-red-600`}>{x.txn_type === "expense" ? amount(Number(x.amount)) : "—"}</Td>
                    </>
                  );
                  return href ? (
                    <ClickRow key={`${x.source}-${x.source_id}`} href={href}>
                      {cells}
                    </ClickRow>
                  ) : (
                    <tr key={`${x.source}-${x.source_id}`}>{cells}</tr>
                  );
                })}
                {totalRow(2)}
              </Table>
            )}
          </Fold>
        )}
        <CashDetails ctx={ctx} period={period} cash={cash} />
      </div>
    </>
  );
}
