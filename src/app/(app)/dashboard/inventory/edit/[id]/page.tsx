import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { DateInput } from "@/components/date-input";
import { ButtonLink, Card, Field, Input, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { EXPENSES, fromExpenses } from "@/lib/finance";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { receiptUrls } from "@/lib/receipts";
import { purchaseOwed, type StockItem, type StockMove } from "@/lib/trade";
import { updateMove, updatePurchase } from "../../actions";
import { PurchaseForm } from "../../purchase-form";
import { ReturnFields } from "../../return-fields";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("stock.editMove") };
}

const text = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Number(v)));

/** Corrects one stock entry. Counts can't be edited (count again), nor entries kept by a flock's log or a health record. */
export default async function EditStockMovePage({ params, searchParams }: PageProps<"/dashboard/inventory/edit/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, farm } = await requireRole(STAFF);
  const { t } = await getI18n();
  const sp = await searchParams;
  const { from } = sp;
  const { data } = await supabase.from("inventory_moves").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle();
  const move = data as StockMove | null;
  if (!move || move.move_type === "adjust" || move.log_id || move.health_id) notFound();

  const [{ data: itemRows }, { data: supplierRows }, photos] = await Promise.all([
    supabase.from("inventory_stock").select("id, name, unit, on_hand, archived").eq("farm_id", farm.id).order("name"),
    supabase.from("supplier_balances").select("id, name, due, archived").eq("farm_id", farm.id).order("name"),
    receiptUrls(supabase, [move.photo_path]),
  ]);
  const items = ((itemRows ?? []) as StockItem[]).filter((i) => !i.archived || i.id === move.item_id).map((i) => ({ id: i.id, name: i.name, unit: i.unit, on_hand: Number(i.on_hand) }));
  const suppliers = ((supplierRows ?? []) as { id: string; name: string; due: number; archived: boolean }[])
    .filter((s) => !s.archived || s.id === move.supplier_id)
    .map((s) => ({ id: s.id, name: s.name, due: Number(s.due) }));
  const item = items.find((i) => i.id === move.item_id);
  // Back to where it was opened from: the supplier's account or the item.
  const back = fromExpenses(sp) ? EXPENSES : from === "supplier" && move.supplier_id ? `/dashboard/suppliers/${move.supplier_id}` : `/dashboard/inventory/${move.item_id}`;
  const owed = purchaseOwed(move);
  const total = Number(move.total_cost ?? 0);

  return (
    <>
      <PageHeader title={t("stock.editMove")} description={`${t(`stock.moveTab.${move.move_type}`)} · ${item?.name ?? ""}`} action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>} />
      <Card className="max-w-xl">
        {move.move_type === "purchase" ? (
          <PurchaseForm
            action={updatePurchase}
            farmId={farm.id}
            currency={farm.currency}
            items={items}
            suppliers={suppliers}
            today={today()}
            successHref={back}
            saved={{
              id: move.id,
              item: move.item_id,
              date: move.move_date,
              qty: text(move.quantity),
              rate: text(move.unit_cost),
              amount: text(move.total_cost),
              expiry: move.expiry_date ?? "",
              supplier: move.supplier_id ?? "",
              mode: owed <= 0 ? "full" : owed >= total ? "none" : "part",
              paid: owed > 0 && owed < total ? text(move.paid_amount) : "",
              due: move.due_date ?? "",
              notes: move.notes ?? "",
              account: move.account,
              photo: move.photo_path ? { path: move.photo_path, url: photos.get(move.photo_path) ?? null } : null,
            }}
          />
        ) : (
          <ActionForm action={updateMove} submitLabel={t("common.save")} successHref={back}>
            <input type="hidden" name="id" value={move.id} />
            <Field label={t("common.date")}>
              <DateInput name="move_date" defaultValue={move.move_date} max={today()} required />
            </Field>
            {move.move_type === "return" ? (
              <ReturnFields currency={farm.currency} suppliers={suppliers} supplier={move.supplier_id ?? ""} saved={{ quantity: text(move.quantity), amount: text(move.total_cost), refund: owed < 0 ? "credit" : "cash" }} />
            ) : (
              <Field label={t("stock.useQty")}>
                <Input name="quantity" type="number" min="0.001" step="0.001" inputMode="decimal" required defaultValue={text(move.quantity)} />
              </Field>
            )}
            <Field label={t("common.notes")}>
              <Input name="notes" maxLength={500} defaultValue={move.notes ?? ""} />
            </Field>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
