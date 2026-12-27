import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/local-link";
import { Logo } from "@/components/logo";
import { PrintButton } from "@/components/print-button";
import { READERS, requireRole } from "@/lib/auth";
import { addMonths, monthBounds } from "@/lib/bill";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { SITE_URL } from "@/lib/site";
import { supplierMonth, supplierStatement, whatsappNumber, type ItemUnit, type StockMove, type Supplier, type SupplierPayment } from "@/lib/trade";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sup.account"), robots: { index: false, follow: false } };
}

type Move = StockMove & { inventory_items: { name: string; unit: ItemUnit } | null };

/** A supplier's account for one month, to print or send: what was owed, each purchase and payment, what is owed. */
export default async function SupplierAccountPage({ params, searchParams }: PageProps<"/dashboard/inventory/suppliers/[id]/account">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  const month = typeof sp.month === "string" && monthBounds(sp.month) ? sp.month : today().slice(0, 7);
  const { from, to } = monthBounds(month)!;
  const { supabase, farm } = await requireRole(READERS);
  const { t, f } = await getI18n();
  const [{ data: row }, { data: moveRows }, { data: payRows }] = await Promise.all([
    supabase.from("supplier_balances").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle(),
    supabase.from("inventory_moves").select("*, inventory_items(name, unit)").eq("supplier_id", id).eq("farm_id", farm.id).lte("move_date", to).order("move_date").order("created_at").limit(10000),
    supabase.from("supplier_payments").select("*").eq("supplier_id", id).eq("farm_id", farm.id).lte("pay_date", to).order("pay_date").order("created_at").limit(10000),
  ]);
  const supplier = row as Supplier | null;
  if (!supplier) notFound();
  const { opening, lines, closing } = supplierMonth(Number(supplier.opening_due), supplierStatement(Number(supplier.opening_due), (moveRows ?? []) as Move[], (payRows ?? []) as SupplierPayment[]), from, to);
  const money = (n: number) => f.money(n, farm.currency);
  const due = (n: number) => (n >= 0 ? money(n) : `${money(-n)} (${t("sales.advance")})`);
  const sign = (m: Move) => (m.move_type === "return" ? -1 : 1);
  const paidThen = (m: Move) => Number(m.paid_amount ?? m.total_cost ?? 0);
  const bought = lines.reduce((s, l) => s + (l.kind === "purchase" ? sign(l.move) * Number(l.move.total_cost ?? 0) : 0), 0);
  const paid = lines.reduce((s, l) => s + (l.kind === "purchase" ? sign(l.move) * paidThen(l.move) : Number(l.payment.amount)), 0);
  const monthName = f.month(`${month}-01`);
  const text = [
    t("sup.waAccount", { name: supplier.name, farm: farm.name, month: monthName }),
    `${t("sup.startDue")}: ${due(opening)}`,
    `${t("sup.monthBought")}: ${money(bought)}`,
    `${t("sup.monthPaid")}: ${money(paid)}`,
    `${t("sup.endDue")}: ${due(closing)}`,
  ].join("\n");
  const nav = (m: string) => `/dashboard/inventory/suppliers/${supplier.id}/account?month=${m}`;
  const navClass = "rounded-lg border border-stone-300 px-3 py-2 text-sm hover:bg-stone-50";

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/dashboard/inventory/suppliers/${supplier.id}`} className="text-sm font-medium text-stone-600 underline">← {supplier.name}</Link>
        <span className="flex flex-wrap items-center gap-2">
          <Link href={nav(addMonths(month, -1))} className={navClass}>← {t("bill.prev")}</Link>
          <Link href={nav(addMonths(month, 1))} className={navClass}>{t("bill.next")} →</Link>
          <a href={`https://wa.me/${whatsappNumber(supplier.phone) ?? ""}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50">
            {t("sales.sendWhatsapp")}
          </a>
          <PrintButton label={t("print.button")} />
        </span>
      </div>
      <article className="mx-auto max-w-2xl rounded-xl border border-stone-200 bg-white p-6 text-stone-900 sm:p-8 print:border-0 print:p-0" data-testid="supplier-account">
        <header className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <p className="text-xl font-bold">{farm.name}</p>
            {farm.location && <p className="text-sm text-stone-600">{farm.location}</p>}
          </div>
          <div className="text-right">
            <p className="text-lg font-bold">{t("sup.account")}</p>
            <p className="text-sm text-stone-600">{monthName}</p>
          </div>
        </header>
        <p className="mt-4 text-sm">
          <span className="text-stone-500">{t("sup.supplier")}: </span>
          <span className="font-medium">{supplier.name}{supplier.phone ? ` · ${supplier.phone}` : ""}</span>
        </p>
        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wide text-stone-500">
              <th className="py-2 font-medium">{t("common.date")}</th>
              <th className="py-2 font-medium">{t("bill.item")}</th>
              <th className="py-2 text-right font-medium">{t("bill.amount")}</th>
              <th className="py-2 text-right font-medium">{t("sales.colBalance")}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-stone-100 text-stone-600">
              <td className="py-1.5">{f.date(from)}</td>
              <td className="py-1.5">{t("sup.startDue")}</td>
              <td />
              <td className="py-1.5 text-right tabular-nums">{due(opening)}</td>
            </tr>
            {lines.map((l) => (
              <tr key={`${l.kind}-${l.id}`} className="border-b border-stone-100">
                <td className="whitespace-nowrap py-1.5">{f.date(l.date)}</td>
                <td className="py-1.5">
                  {l.kind === "purchase" ? (
                    <>
                      {l.move.move_type === "return" && `${t("stock.moveTab.return")}: `}
                      {l.move.inventory_items?.name} {f.number(Number(l.move.quantity), 3)} {l.move.inventory_items && t(`stock.unit.${l.move.inventory_items.unit}`)}
                      {paidThen(l.move) > 0 && (
                        <span className="block text-xs text-emerald-700">{t(l.move.move_type === "return" ? "sup.refundedThen" : "sup.paidThen", { amount: money(paidThen(l.move)) })}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-emerald-700">{t("sup.paymentWord")} · {t(`sales.methodName.${l.payment.method}`)}</span>
                  )}
                </td>
                <td className={`py-1.5 text-right tabular-nums ${l.kind === "payment" ? "text-emerald-700" : ""}`}>
                  {l.kind === "payment" ? `−${money(Number(l.payment.amount))}` : `${l.move.move_type === "return" ? "−" : ""}${money(Number(l.move.total_cost ?? 0))}`}
                </td>
                <td className="py-1.5 text-right tabular-nums">{due(l.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {lines.length === 0 && <p className="py-3 text-sm text-stone-500">{t("sup.nothing")}</p>}
        <dl className="mt-4 grid gap-1 text-sm">
          {([["sup.startDue", due(opening)], ["sup.monthBought", money(bought)], ["sup.monthPaid", money(paid)]] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-stone-500">{t(k)}</dt>
              <dd className="tabular-nums">{v}</dd>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-4 border-t border-stone-200 pt-2 text-base">
            <dt className="font-semibold">{t("sup.endDue")}</dt>
            <dd className="font-extrabold tabular-nums">{due(closing)}</dd>
          </div>
        </dl>
        <footer className="mt-8 flex justify-end text-xs text-stone-500">
          <span className="flex flex-col items-end gap-1"><Logo />{SITE_URL.replace(/^https?:\/\//, "")}</span>
        </footer>
      </article>
    </>
  );
}
