import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import Link from "@/components/local-link";
import { SupplierFields } from "@/components/supplier-fields";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { MANAGERS, READERS, requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { receiptUrls } from "@/lib/receipts";
import { supplierStatement, unpaidPurchases, type ItemUnit, type StockMove, type Supplier, type SupplierPayment } from "@/lib/trade";
import { deleteMove, deleteSupplierPayment, updateSupplier } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sup.supplier") };
}

type Purchase = StockMove & { inventory_items: { name: string; unit: ItemUnit } | null };

export default async function SupplierPage({ params }: PageProps<"/dashboard/inventory/suppliers/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, farm, role } = await requireRole(READERS);
  const i18n = await getI18n();
  const { t, f } = i18n;

  const [{ data: supplierRow }, { data: moveRows }, { data: payRows }] = await Promise.all([
    supabase.from("supplier_balances").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle(),
    supabase.from("inventory_moves").select("*, inventory_items(name, unit)").eq("supplier_id", id).eq("farm_id", farm.id).order("move_date", { ascending: false }).order("created_at", { ascending: false }).limit(20000),
    supabase.from("supplier_payments").select("*").eq("supplier_id", id).eq("farm_id", farm.id).order("pay_date", { ascending: false }).order("created_at", { ascending: false }).limit(20000),
  ]);
  const supplier = supplierRow as Supplier | null;
  if (!supplier) notFound();
  const opening = Number(supplier.opening_due);
  const due = Number(supplier.due);
  // Oldest first for the running balance, newest first on the page.
  const moves = (moveRows ?? []) as Purchase[];
  // The day to pay by shows only on purchases the due is still for.
  const unpaid = new Set(unpaidPurchases(due, moves.filter((m) => m.move_type === "purchase")).map((u) => u.move.id));
  const photos = await receiptUrls(supabase, moves.map((m) => m.photo_path));
  const canWrite = STAFF.includes(role);
  const day = today();
  const lines = supplierStatement(opening, [...moves].reverse(), ((payRows ?? []) as SupplierPayment[]).reverse()).reverse();
  const canDelete = MANAGERS.includes(role);
  const money = (n: number) => f.money(n, farm.currency);
  const balance = (n: number) => (n < 0 ? `${t("sales.advance")} ${money(-n)}` : money(n));
  const balanceColor = (n: number) => (n > 0 ? "text-red-700" : "text-stone-600");

  return (
    <>
      <PageHeader
        title={supplier.name}
        description={supplier.phone ?? undefined}
        action={
          <span className="flex flex-wrap gap-2">
            <ButtonLink href={`/dashboard/inventory/suppliers/pay?supplier=${supplier.id}`}>{t("sup.payShort")}</ButtonLink>
            <ButtonLink href={`/dashboard/inventory/move?type=purchase&supplier=${supplier.id}`} variant="secondary">+ {t("sup.buyMore")}</ButtonLink>
            <ButtonLink href={`/dashboard/inventory/move?type=return&supplier=${supplier.id}`} variant="secondary">{t("stock.moveTab.return")}</ButtonLink>
            <ButtonLink href={`/dashboard/inventory/suppliers/${supplier.id}/account`} variant="secondary">{t("sup.printShare")}</ButtonLink>
            <ButtonLink href="/dashboard/inventory" variant="secondary">{t("common.back")}</ButtonLink>
          </span>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3" data-testid="supplier-totals">
        <StatCard
          label={due < 0 ? t("sales.advance") : t("sales.due")}
          value={money(Math.abs(due))}
          hint={due === 0 ? t("sup.clear") : undefined}
          tone={due > 0 ? "bad" : "good"}
        />
        <StatCard label={t("sup.totalBought")} value={money(Number(supplier.total_bought))} />
        <StatCard label={t("sup.totalPaid")} value={money(Number(supplier.total_paid))} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card title={t("sup.statement")} description={t("sup.statementDesc")}>
          {lines.length === 0 && opening === 0 ? (
            <EmptyState title={t("sup.noEntries")} />
          ) : (
            <Table head={[t("common.date"), t("sales.entry"), t("sales.colAmount"), t("sales.colBalance"), ""]}>
              {lines.map((l) => (
                <tr key={`${l.kind}-${l.id}`}>
                  <Td className="whitespace-nowrap">{f.date(l.date)}</Td>
                  <Td>
                    {l.kind === "purchase" ? (
                      <>
                        {l.move.move_type === "return" && <Badge tone="red">{t("stock.moveTab.return")}</Badge>}{" "}
                        <Link href={`/dashboard/inventory/${l.move.item_id}`} className="font-medium text-emerald-700 hover:underline">{l.move.inventory_items?.name ?? "—"}</Link>{" "}
                        <span className="tabular-nums">
                          {f.number(Number(l.move.quantity), 3)} {l.move.inventory_items && t(`stock.unit.${l.move.inventory_items.unit}`)}
                        </span>
                        {l.move.total_cost !== null && (l.move.paid_amount == null || Number(l.move.paid_amount) > 0) && (
                          <span className="block text-xs text-emerald-700">{t(l.move.move_type === "return" ? "sup.refundedThen" : "sup.paidThen", { amount: money(Number(l.move.paid_amount ?? l.move.total_cost)) })}</span>
                        )}
                        {l.move.due_date && unpaid.has(l.move.id) && (
                          <span className={`block text-xs ${l.move.due_date < day ? "text-red-700" : "text-amber-800"}`}>{t("sup.payBy", { date: f.date(l.move.due_date) })}</span>
                        )}
                        {l.move.photo_path && photos.has(l.move.photo_path) && (
                          <a href={photos.get(l.move.photo_path) ?? undefined} target="_blank" rel="noopener noreferrer" className="block text-xs text-emerald-700 hover:underline">{t("stock.photo")}</a>
                        )}
                      </>
                    ) : (
                      <>
                        <Badge tone="green">{t("sup.paymentWord")}</Badge> {t(`sales.methodName.${l.payment.method}`)}
                      </>
                    )}
                    {(l.kind === "purchase" ? l.move.notes : l.payment.notes) && (
                      <span className="block text-xs text-stone-500">{l.kind === "purchase" ? l.move.notes : l.payment.notes}</span>
                    )}
                  </Td>
                  <Td className={`tabular-nums ${l.kind === "payment" ? "text-emerald-700" : ""}`}>
                    {l.kind === "payment" ? `−${money(Number(l.payment.amount))}` : l.move.total_cost !== null ? `${l.move.move_type === "return" ? "−" : ""}${money(Number(l.move.total_cost))}` : "—"}
                  </Td>
                  <Td className={`font-medium tabular-nums ${balanceColor(l.balance)}`}>{balance(l.balance)}</Td>
                  <Td>
                    {canWrite && l.kind === "purchase" && (
                      <Link href={`/dashboard/inventory/edit/${l.id}?from=supplier`} className="mr-3 text-sm font-medium text-emerald-700 hover:underline">{t("common.edit")}</Link>
                    )}
                    {canDelete && (
                      <ConfirmForm
                        action={l.kind === "purchase" ? deleteMove : deleteSupplierPayment}
                        fields={{ id: l.id }}
                        confirm={t(l.kind === "purchase" ? "sup.confirmDeletePurchase" : "sup.confirmDeletePayment")}
                        label={t("common.delete")}
                        variant="ghost"
                      />
                    )}
                  </Td>
                </tr>
              ))}
              {opening !== 0 && (
                <tr>
                  <Td>—</Td>
                  <Td>{opening > 0 ? t("sup.openingLine") : t("sup.openingAdvance")}</Td>
                  <Td className="tabular-nums">{money(Math.abs(opening))}</Td>
                  <Td className={`font-medium tabular-nums ${balanceColor(opening)}`}>{balance(opening)}</Td>
                  <Td>{null}</Td>
                </tr>
              )}
            </Table>
          )}
        </Card>

        <Card title={t("sup.edit")}>
          <ActionForm action={updateSupplier} submitLabel={t("common.save")}>
            <input type="hidden" name="id" value={supplier.id} />
            <SupplierFields i18n={i18n} supplier={supplier} currency={farm.currency} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="archived" defaultChecked={supplier.archived} className="accent-emerald-700" />
              {t("sup.archive")}
            </label>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
