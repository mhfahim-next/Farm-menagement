import type { Metadata } from "next";
import Link from "@/components/local-link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import { StockItemFields } from "@/components/stock-item-fields";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { MANAGERS, requireRole, READERS, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { withUsedDays } from "@/lib/stock-use-data";
import { getI18n } from "@/lib/i18n/server";
import { receiptUrls } from "@/lib/receipts";
import { daysLeft, isLow, lotsLeft, priceBySupplier, purchaseOwed, type StockItem, type StockMove } from "@/lib/trade";
import { deleteMove, updateItem } from "../actions";
import { moduleAllowed } from "@/lib/modules";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("stock.title") };
}

export default async function StockItemPage({ params }: PageProps<"/dashboard/inventory/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireRole(READERS);
  const { supabase, farm, role } = ctx;
  const i18n = await getI18n();
  const { t, f, o, options } = i18n;

  const [{ data: itemRow }, { data: moveRows }, { data: flockRows }, { data: buyRows }] = await Promise.all([
    supabase.from("inventory_stock").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle(),
    supabase.from("inventory_moves").select("*").eq("item_id", id).eq("farm_id", farm.id).order("move_date", { ascending: false }).order("created_at", { ascending: false }).limit(300),
    supabase.from("flocks").select("id, name").eq("farm_id", farm.id),
    supabase.from("inventory_moves").select("*").eq("item_id", id).eq("farm_id", farm.id).eq("move_type", "purchase").order("move_date", { ascending: false }).limit(20000),
  ]);
  const item = itemRow ? (await withUsedDays(ctx, [itemRow as StockItem]))[0] : null;
  if (!item) notFound();
  const moves = (moveRows ?? []) as StockMove[];
  const bought = (buyRows ?? []) as StockMove[];
  const prices = priceBySupplier(bought);
  // What is left of each lot that has an expiry date (optional on a purchase).
  const lots = lotsLeft(Number(item.on_hand), bought.flatMap((m) => (m.expiry_date ? [{ id: m.id, expiry_date: m.expiry_date, quantity: Number(m.quantity) }] : [])));
  const photos = await receiptUrls(supabase, moves.map((m) => m.photo_path));
  const canWrite = STAFF.includes(role);
  const day = today();
  const flockName = new Map((flockRows ?? []).map((x) => [x.id as string, x.name as string]));
  const canDelete = MANAGERS.includes(role);
  const money = (n: number) => f.money(n, farm.currency);
  const unit = t(`stock.unit.${item.unit}`);
  const qty = (n: number) => `${f.number(n, 3)} ${unit}`;
  const days = daysLeft(item);
  const modules = options("txn_module").filter(
    (m) => moduleAllowed(farm, m.value),
  );

  return (
    <>
      <PageHeader
        title={item.name}
        description={`${t(`stock.kind.${item.kind}`)} · ${o("txn_module", item.module)}`}
        action={
          <span className="flex flex-wrap gap-2">
            <ButtonLink href={`/dashboard/inventory/move?type=purchase&item=${item.id}`}>+ {t("stock.buy")}</ButtonLink>
            <ButtonLink href={`/dashboard/inventory/move?type=use&item=${item.id}`} variant="secondary">− {t("stock.use")}</ButtonLink>
            <ButtonLink href={`/dashboard/inventory/move?type=adjust&item=${item.id}`} variant="secondary">{t("stock.moveTab.adjust")}</ButtonLink>
            <ButtonLink href={`/dashboard/inventory/move?type=return&item=${item.id}`} variant="secondary">{t("stock.moveTab.return")}</ButtonLink>
            <ButtonLink href="/dashboard/inventory" variant="secondary">{t("common.back")}</ButtonLink>
          </span>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label={t("stock.colOnHand")} value={qty(Number(item.on_hand))} tone={isLow(item) || Number(item.on_hand) < 0 ? "bad" : "default"} />
        <StatCard label={t("stock.colAvgCost")} value={item.avg_cost !== null ? `${money(Number(item.avg_cost))} / ${unit}` : "—"} />
        <StatCard label={t("stock.used30")} value={qty(Number(item.used_30d))} />
        <StatCard label={t("stock.colDaysLeft")} value={days === null ? "—" : t("stock.days", { n: f.number(days) })} />
      </div>
      {isLow(item) && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">⚠ {t("stock.lowOne", { n: qty(Number(item.low_stock)) })}</p>
      )}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <div className="grid gap-6">
        {lots.length > 0 && (
          <Card title={t("stock.lots")} description={t("stock.lotsDesc")}>
            <ul className="divide-y divide-stone-100 text-sm" data-testid="lots">
              {lots.map(({ lot, left }) => (
                <li key={lot.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex items-center gap-2">
                    {f.date(lot.expiry_date)}
                    {lot.expiry_date < day && <Badge tone="red">{t("rem.expired")}</Badge>}
                  </span>
                  <span className="tabular-nums">{qty(left)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {prices.length > 0 && (
          <Card title={t("stock.prices")} description={t("stock.pricesDesc", { unit })}>
            <Table head={[t("sup.supplier"), t("stock.priceLast"), t("stock.priceAverage"), t("stock.priceTimes")]}>
              {prices.map((p, i) => (
                <tr key={p.key}>
                  <Td>
                    {p.supplierId ? (
                      <Link href={`/dashboard/inventory/suppliers/${p.supplierId}`} className="font-medium text-emerald-700 hover:underline">{p.supplier}</Link>
                    ) : (
                      (p.supplier ?? t("sup.none"))
                    )}
                    {i === 0 && prices.length > 1 && prices[1].last > p.last && <span className="ml-2"><Badge tone="green">{t("stock.priceBest")}</Badge></span>}
                  </Td>
                  <Td className="tabular-nums">
                    {money(p.last)}
                    <span className="block text-xs text-stone-500">{f.date(p.lastDate)}</span>
                  </Td>
                  <Td className="tabular-nums">{money(p.average)}</Td>
                  <Td className="tabular-nums">{f.number(p.times)}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
        <Card title={t("stock.history")}>
          {moves.length === 0 ? (
            <EmptyState title={t("stock.noMoves")} />
          ) : (
            <Table head={[t("common.date"), t("stock.colType"), t("stock.colQty"), t("stock.colCost"), t("common.notes"), ""]}>
              {moves.map((m) => (
                <tr key={m.id}>
                  <Td>{f.date(m.move_date)}</Td>
                  <Td>
                    <Badge tone={m.move_type === "purchase" ? "green" : m.move_type === "use" ? "blue" : m.move_type === "return" ? "red" : "amber"}>{t(`stock.moveTab.${m.move_type}`)}</Badge>
                  </Td>
                  <Td className="tabular-nums">
                    {m.move_type === "use" || m.move_type === "return" ? "−" : Number(m.quantity) > 0 ? "+" : "−"}
                    {qty(Math.abs(Number(m.quantity)))}
                  </Td>
                  <Td className="tabular-nums">
                    {m.total_cost !== null ? money(Number(m.total_cost)) : "—"}
                    {m.unit_cost !== null && <span className="block text-xs text-stone-500">{money(Number(m.unit_cost))} / {unit}</span>}
                    {purchaseOwed(m) > 0 && <span className="block text-xs text-amber-800">{t("sales.owedShort", { amount: money(purchaseOwed(m)) })}</span>}
                  </Td>
                  <Td>
                    {m.supplier_id ? (
                      <Link href={`/dashboard/inventory/suppliers/${m.supplier_id}`} className="block text-emerald-700 hover:underline">{m.supplier}</Link>
                    ) : (
                      m.supplier && <span className="block">{m.supplier}</span>
                    )}
                    {m.flock_id && <span className="block text-xs text-stone-500">{flockName.get(m.flock_id)}</span>}
                    {m.log_id && m.flock_id && (
                      <Link href={`/dashboard/flocks/${m.flock_id}/log?date=${m.move_date}`} className="block text-xs text-emerald-700 hover:underline">{t("stock.fromLog")}</Link>
                    )}
                    {m.health_id && (
                      <Link href={`/dashboard/health/${m.health_id}/edit`} className="block text-xs text-emerald-700 hover:underline">{t("stock.fromHealth")}</Link>
                    )}
                    {m.source && <span className="block text-xs text-stone-500">{t(m.source === "cattle_feed_auto" ? "stock.fromFeedAuto" : "stock.fromFeed")}</span>}
                    {m.expiry_date && <span className="block text-xs text-stone-500">{t("stock.expiresOn", { date: f.date(m.expiry_date) })}</span>}
                    {m.photo_path && photos.has(m.photo_path) && (
                      <a href={photos.get(m.photo_path) ?? undefined} target="_blank" rel="noopener noreferrer" className="block text-xs text-emerald-700 hover:underline">{t("stock.photo")}</a>
                    )}
                    {m.module && !m.flock_id && !m.source && !m.health_id && <span className="block text-xs text-stone-500">{o("txn_module", m.module)}</span>}
                    {m.notes}
                  </Td>
                  <Td>
                    {canWrite && m.move_type !== "adjust" && !m.log_id && !m.health_id && (
                      <Link href={`/dashboard/inventory/edit/${m.id}`} className="mr-3 text-sm font-medium text-emerald-700 hover:underline">{t("common.edit")}</Link>
                    )}
                    {canDelete && !m.log_id && !m.health_id && (
                      <ConfirmForm action={deleteMove} fields={{ id: m.id }} confirm={t("stock.confirmDeleteMove")} label={t("common.delete")} variant="ghost" />
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        </div>

        <Card title={t("stock.editItem")}>
          <ActionForm action={updateItem} submitLabel={t("common.save")}>
            <input type="hidden" name="id" value={item.id} />
            <StockItemFields i18n={i18n} item={item} modules={modules} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="archived" defaultChecked={item.archived} className="accent-emerald-700" />
              {t("stock.archive")}
            </label>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
