import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ClickRow } from "@/components/click-row";
import { PeriodBar } from "@/components/period-bar";
import { ConfirmForm } from "@/components/confirm-form";
import { ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { MANAGERS, requireRole, READERS } from "@/lib/auth";
import { periodOf, salesByDay, salesTotals } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import type { Buyer, Payment, Sale } from "@/lib/trade";
import { deleteSale } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sales.title") };
}

export default async function SalesPage({ searchParams }: PageProps<"/dashboard/sales">) {
  const { supabase, farm, role } = await requireRole(READERS);
  const { t, f, o } = await getI18n();
  const period = periodOf(await searchParams, today());
  const { from, to } = period;

  const [{ data: buyerRows }, { data: saleRows, error }, { data: payRows, error: payError }] = await Promise.all([
    supabase.from("buyer_balances").select("*").eq("farm_id", farm.id).order("due", { ascending: false }).order("name"),
    supabase.from("sales").select("*").eq("farm_id", farm.id).gte("sale_date", from).lte("sale_date", to).order("sale_date", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("buyer_payments").select("*").eq("farm_id", farm.id).gte("pay_date", from).lte("pay_date", to).order("created_at", { ascending: false }),
  ]);
  if (error || payError) throw new Error((error ?? payError)!.message);
  const everyone = (buyerRows ?? []) as Buyer[];
  const buyers = everyone.filter((b) => !b.archived);
  const sales = (saleRows ?? []) as Sale[];
  const payments = (payRows ?? []) as Payment[];
  const buyerName = new Map(everyone.map((b) => [b.id, b.name]));
  const canDelete = MANAGERS.includes(role);
  const money = (n: number) => f.money(n, farm.currency);
  const orDash = (n: number) => (n > 0 ? money(n) : "—");
  const litres = (n: number) => t("common.litersShort", { n: f.number(n, 1) });
  const right = (label: string) => <span className="block text-right">{label}</span>;
  const buyerLink = (id: string) => (
    <Link href={`/dashboard/sales/buyers/${id}`} className="font-medium text-emerald-700 hover:underline">{buyerName.get(id) ?? "—"}</Link>
  );

  const total = salesTotals(sales, payments);
  const days = period.mode === "month" ? salesByDay(sales, payments) : [];
  const dues = buyers.reduce((s, b) => s + Math.max(0, Number(b.due)), 0);
  const owing = buyers.filter((b) => Number(b.due) > 0);
  const num = "text-right tabular-nums";

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={t("sales.title")}
          description={t("sales.desc")}
          action={
            <span className="flex flex-wrap gap-2">
              <ButtonLink href="/dashboard/sales/new"><span aria-hidden>🧾</span>{t("sales.newSale")}</ButtonLink>
              <ButtonLink href="/dashboard/sales/payment" variant="secondary"><span aria-hidden>💵</span>{t("sales.receivePayment")}</ButtonLink>
              <ButtonLink href="/dashboard/sales/buyers/new" variant="secondary"><span aria-hidden>👤</span>{t("sales.newBuyer")}</ButtonLink>
            </span>
          }
        />
      </div>

      <PeriodBar path="/dashboard/sales" period={period} kind="sales" role={role} farmName={farm.name} title={t("sales.title")} />

      <div className={`grid grid-cols-2 gap-4 ${farm.has_dairy && farm.has_layer ? "lg:grid-cols-5" : "lg:grid-cols-4"} print:grid-cols-4`} data-testid="sales-totals">
        <StatCard label={t("sales.soldDay")} value={money(total.sold)} />
        {farm.has_dairy && <StatCard label={t("sales.milkSold")} value={litres(total.litres)} />}
        {farm.has_layer && <StatCard label={t("sales.eggsSold")} value={f.number(total.eggs)} />}
        <StatCard label={t("sales.received")} value={money(total.received)} tone="good" />
        <StatCard label={t("sales.newDue")} value={money(total.owed)} tone={total.owed > 0 ? "warn" : "default"} />
      </div>

      <div className="mt-6 grid gap-6">
        {period.mode === "day" ? (
          <Card title={t("sales.dayTitle")}>
            {sales.length + payments.length === 0 ? (
              <EmptyState title={t("sales.noDay")} />
            ) : (
              <Table head={[t("sales.buyer"), t("sales.entry"), right(t("sales.colAmount")), right(t("sales.colPaid")), right(t("sales.due")), ""]}>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <Td>{s.buyer_id ? buyerLink(s.buyer_id) : t("sales.cash")}</Td>
                    <Td>
                      {t(`sales.productName.${s.product}`)} {f.number(Number(s.quantity), 3)} {t(`sales.unitName.${s.unit}`)}
                      {s.unit_price != null && ` × ${money(Number(s.unit_price))}`}
                      {s.session && <span className="text-stone-500"> · {o("milk_session", s.session)}</span>}
                      {s.notes && <span className="block text-xs text-stone-500">{s.notes}</span>}
                    </Td>
                    <Td className={num}>{money(Number(s.amount))}</Td>
                    <Td className={num}>{orDash(Number(s.paid_amount))}</Td>
                    <Td className={`${num} text-amber-800`}>{orDash(Number(s.amount) - Number(s.paid_amount))}</Td>
                    <Td className="whitespace-nowrap text-right print:hidden">
                      <Link href={`/dashboard/sales/memo/${s.id}`} className="mr-2 text-sm text-emerald-700 hover:underline">
                        {t("bill.memoLink")}
                      </Link>
                      {canDelete && (
                        <ConfirmForm action={deleteSale} fields={{ id: s.id }} confirm={t("sales.confirmDeleteSale")} label={t("common.delete")} variant="ghost" />
                      )}
                    </Td>
                  </tr>
                ))}
                {payments.map((p) => (
                  <tr key={p.id}>
                    <Td>{buyerLink(p.buyer_id)}</Td>
                    <Td>
                      {t("sales.oldDuePaid")} · {t(`sales.methodName.${p.method}`)}
                    </Td>
                    <Td className={num}>—</Td>
                    <Td className={`${num} text-emerald-700`}>{money(Number(p.amount))}</Td>
                    <Td className={num}>—</Td>
                    <Td className="print:hidden">{null}</Td>
                  </tr>
                ))}
                <tr className="font-semibold" data-testid="sales-total-row">
                  <Td>{t("period.total")}</Td>
                  <Td>{null}</Td>
                  <Td className={num}>{money(total.sold)}</Td>
                  <Td className={num}>{money(total.received)}</Td>
                  <Td className={num}>{orDash(total.owed)}</Td>
                  <Td className="print:hidden">{null}</Td>
                </tr>
              </Table>
            )}
          </Card>
        ) : (
          <Card title={t("sales.daysTitle")} description={t("period.openDay")}>
            {days.length === 0 ? (
              <EmptyState title={t("sales.noSalesMonth")} />
            ) : (
              <Table head={[t("common.date"), ...(farm.has_dairy ? [right(t("sales.milkSold"))] : []), ...(farm.has_layer ? [right(t("sales.eggsSold"))] : []), right(t("sales.soldDay")), right(t("sales.received")), right(t("sales.newDue"))]}>
                {days.map((d) => (
                  <ClickRow key={d.day} href={`/dashboard/sales?day=${d.day}`}>
                    <Td>
                      <Link href={`/dashboard/sales?day=${d.day}`} className="font-medium text-emerald-700 hover:underline">{f.date(d.day)}</Link>
                    </Td>
                    {farm.has_dairy && <Td className={num}>{d.litres > 0 ? litres(d.litres) : "—"}</Td>}
                    {farm.has_layer && <Td className={num}>{d.eggs > 0 ? f.number(d.eggs) : "—"}</Td>}
                    <Td className={num}>{orDash(d.sold)}</Td>
                    <Td className={num}>{orDash(d.received)}</Td>
                    <Td className={`${num} text-amber-800`}>{orDash(d.owed)}</Td>
                  </ClickRow>
                ))}
                <tr className="font-semibold" data-testid="sales-total-row">
                  <Td>{t("period.total")}</Td>
                  {farm.has_dairy && <Td className={num}>{litres(total.litres)}</Td>}
                  {farm.has_layer && <Td className={num}>{f.number(total.eggs)}</Td>}
                  <Td className={num}>{money(total.sold)}</Td>
                  <Td className={num}>{money(total.received)}</Td>
                  <Td className={num}>{orDash(total.owed)}</Td>
                </tr>
              </Table>
            )}
          </Card>
        )}

        <Card title={t("sales.buyers")} className="print:hidden" description={owing.length ? `${t("sales.buyersOwe", { n: f.number(owing.length) })} ${t("sales.duesTotal")}: ${money(dues)}` : t("sales.buyersDesc")}>
          {buyers.length === 0 ? (
            <EmptyState title={t("sales.noBuyers")}>{t("sales.noBuyersBody")}</EmptyState>
          ) : (
            <Table head={[t("sales.buyer"), t("sales.lastSale"), t("sales.due")]}>
              {buyers.map((b) => (
                <ClickRow key={b.id} href={`/dashboard/sales/buyers/${b.id}`}>
                  <Td>
                    <Link href={`/dashboard/sales/buyers/${b.id}`} className="font-medium text-emerald-700 hover:underline">{b.name}</Link>
                    {b.phone && <span className="block text-xs text-stone-500">{b.phone}</span>}
                  </Td>
                  <Td>{b.last_sale ? f.date(b.last_sale) : "—"}</Td>
                  <Td className={`text-right font-medium tabular-nums ${Number(b.due) > 0 ? "text-amber-800" : "text-stone-500"}`}>
                    {Number(b.due) < 0 ? `${t("sales.advance")} ${money(-Number(b.due))}` : money(Number(b.due))}
                  </Td>
                </ClickRow>
              ))}
            </Table>
          )}
        </Card>
      </div>
      <p className="mt-3 text-xs text-stone-500 print:hidden">{t("sales.financeNote")}</p>
    </>
  );
}
