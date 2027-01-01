import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ClickRow } from "@/components/click-row";
import { PeriodBar } from "@/components/period-bar";
import { DeleteIcon, EditIcon } from "@/components/row-icons";
import { ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { MANAGERS, requireRole, READERS, STAFF } from "@/lib/auth";
import { periodOf, salesByDay, salesTotals } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import type { Buyer, Payment, Sale } from "@/lib/trade";
import { deletePayment, deleteSale } from "./actions";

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
  const sales = (saleRows ?? []) as Sale[];
  const payments = (payRows ?? []) as Payment[];
  const buyerName = new Map(everyone.map((b) => [b.id, b.name]));
  const canWrite = STAFF.includes(role);
  const canDelete = MANAGERS.includes(role);
  const money = (n: number) => f.money(n, farm.currency);
  const orDash = (n: number) => (n > 0 ? money(n) : "—");
  const litres = (n: number) => t("common.litersShort", { n: f.number(n, 1) });
  const right = (label: string) => <span className="block text-right">{label}</span>;
  const buyerLink = (id: string) => (
    <Link href={`/dashboard/buyers/${id}`} className="font-medium text-emerald-700 hover:underline">{buyerName.get(id) ?? "—"}</Link>
  );

  const total = salesTotals(sales, payments);
  const days = period.mode === "month" ? salesByDay(sales, payments) : [];
  const owing = everyone.filter((b) => Number(b.due) > 0);
  const dues = owing.reduce((s, b) => s + Number(b.due), 0);
  const num = "text-right tabular-nums";

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={t("sales.title")}
          description={t("sales.desc")}
          action={<ButtonLink href="/dashboard/sales/new"><span aria-hidden>🧾</span>{t("sales.newSale")}</ButtonLink>}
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
                    <Td className="print:hidden">
                      <span className="flex items-center justify-end gap-2">
                      <Link href={`/dashboard/sales/memo/${s.id}`} className="mr-1 text-sm text-emerald-700 hover:underline">
                        {t("bill.memoLink")}
                      </Link>
                      {canWrite && <EditIcon href={`/dashboard/sales/${s.id}/edit`} label={t("common.edit")} />}
                      {canDelete && <DeleteIcon action={deleteSale} id={s.id} confirm={t("sales.confirmDeleteSale")} label={t("common.delete")} />}
                      </span>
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
                    <Td className="print:hidden">
                      <span className="flex items-center justify-end gap-2">
                        {canWrite && <EditIcon href={`/dashboard/sales/payment/${p.id}`} label={t("common.edit")} />}
                        {canDelete && <DeleteIcon action={deletePayment} id={p.id} confirm={t("sales.confirmDeletePayment")} label={t("common.delete")} />}
                      </span>
                    </Td>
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

        {owing.length > 0 && (
          <Link href="/dashboard/buyers?show=due" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:underline print:hidden" data-testid="buyers-owe">
            <span>{t("sales.buyersOwe", { n: f.number(owing.length) })}</span>
            <span className="font-semibold tabular-nums">{t("sales.duesTotal")}: {money(dues)} →</span>
          </Link>
        )}
      </div>
      <p className="mt-3 text-xs text-stone-500 print:hidden">{t("sales.financeNote")}</p>
    </>
  );
}
