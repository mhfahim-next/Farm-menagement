import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ActionTiles } from "@/components/action-tiles";
import { ClickRow } from "@/components/click-row";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { requireRole, READERS, STAFF } from "@/lib/auth";
import { StockUsed } from "@/components/stock-used";
import { withUsedDays } from "@/lib/stock-use-data";
import { getI18n } from "@/lib/i18n/server";
import { daysLeft, isLow, type StockItem, type Supplier } from "@/lib/trade";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("stock.title") };
}

export default async function InventoryPage({ searchParams }: PageProps<"/dashboard/inventory">) {
  const ctx = await requireRole(READERS);
  const { supabase, farm } = ctx;
  const { t, f, o } = await getI18n();
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const [{ data, error }, { data: supplierRows }] = await Promise.all([
    supabase.from("inventory_stock").select("*").eq("farm_id", farm.id).eq("archived", showArchived).order("kind").order("name"),
    supabase.from("supplier_balances").select("*").eq("farm_id", farm.id).order("due", { ascending: false }).order("name"),
  ]);
  if (error) throw new Error(error.message);
  const items = await withUsedDays(ctx, (data ?? []) as StockItem[]);
  const money = (n: number) => f.money(n, farm.currency);
  const qty = (n: number, unit: StockItem["unit"]) => `${f.number(Number(n), 2)} ${t(`stock.unit.${unit}`)}`;
  const allSuppliers = (supplierRows ?? []) as Supplier[];
  // Archived suppliers stay in the totals (the money is still owed) and in the list while something is.
  const suppliers = allSuppliers.filter((s) => !s.archived || Number(s.due) !== 0);
  const owed = suppliers.reduce((s, x) => s + Math.max(0, Number(x.due)), 0);
  const advance = suppliers.reduce((s, x) => s + Math.max(0, -Number(x.due)), 0);
  // The archived view lists the archived ones, so one can be opened and brought back.
  const listed = showArchived ? allSuppliers.filter((s) => s.archived) : suppliers;
  const low = items.filter(isLow);
  const value = items.reduce((s, i) => s + (i.avg_cost ? Math.max(0, Number(i.on_hand)) * Number(i.avg_cost) : 0), 0);

  return (
    <>
      <PageHeader
        title={t("stock.title")}
        description={t("stock.desc")}
      />
      {STAFF.includes(ctx.role) && (
        <ActionTiles
          label={t("stock.title")}
          testId="stock-actions"
          tiles={[
            { href: "/dashboard/inventory/move?type=purchase", icon: "🛒", label: t("stock.addPurchase"), tone: "green" },
            { href: "/dashboard/inventory/move?type=use", icon: "🌾", label: t("stock.addUse"), tone: "amber" },
            ...(suppliers.length > 0 ? [{ href: "/dashboard/inventory/suppliers/pay", icon: "💵", label: t("sup.pay"), tone: "red" } as const] : []),
            { href: "/dashboard/inventory/new", icon: "📦", label: t("stock.newItem"), tone: "plain" },
          ]}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("stock.items")} value={f.number(items.length)} />
        <StatCard label={t("stock.lowCount")} value={f.number(low.length)} tone={low.length ? "bad" : "default"} />
        <StatCard label={t("stock.value")} value={money(value)} />
        <StatCard
          label={t("sup.owedTotal")}
          value={money(owed)}
          hint={advance > 0 ? t("sup.advanceGiven", { amount: money(advance) }) : undefined}
          tone={owed > 0 ? "bad" : "default"}
        />
      </div>

      {low.length > 0 && (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          ⚠ {t("stock.lowNotice", { names: low.map((i) => i.name).join(", ") })}
        </p>
      )}

      <Card className="mt-6">
        {items.length === 0 ? (
          <EmptyState title={showArchived ? t("stock.emptyArchived") : t("stock.empty")}>
            {!showArchived && t("stock.emptyBody")}
          </EmptyState>
        ) : (
          <Table head={[t("stock.colItem"), t("stock.colKind"), t("stock.colOnHand"), t("stock.colAvgCost"), t("stock.colDaysLeft"), ""]}>
            {items.map((i) => {
              const days = daysLeft(i);
              const negative = Number(i.on_hand) < 0;
              return (
                <ClickRow key={i.id} href={`/dashboard/inventory/${i.id}`}>
                  <Td>
                    <Link href={`/dashboard/inventory/${i.id}`} className="font-medium text-emerald-700 hover:underline">{i.name}</Link>
                    <span className="block text-xs text-stone-500">{o("txn_module", i.module)}</span>
                  </Td>
                  <Td>{t(`stock.kind.${i.kind}`)}</Td>
                  <Td className={`tabular-nums font-medium ${negative ? "text-red-600" : ""}`}>
                    {qty(i.on_hand, i.unit)}
                    {isLow(i) && <span className="ml-2"><Badge tone="amber">{t("stock.low")}</Badge></span>}
                    {negative && <span className="block text-xs font-normal text-red-600">{t("stock.negative")}</span>}
                  </Td>
                  <Td className="tabular-nums">{i.avg_cost !== null ? `${money(Number(i.avg_cost))} / ${t(`stock.unit.${i.unit}`)}` : "—"}</Td>
                  <Td className="tabular-nums">{days === null ? "—" : t("stock.days", { n: f.number(days) })}</Td>
                  <Td>
                    <span className="flex justify-end gap-3 text-sm">
                      <Link href={`/dashboard/inventory/move?type=purchase&item=${i.id}`} className="relative z-10 text-emerald-700 hover:underline">+ {t("stock.buy")}</Link>
                      <Link href={`/dashboard/inventory/move?type=use&item=${i.id}`} className="relative z-10 text-stone-700 hover:underline">− {t("stock.use")}</Link>
                    </span>
                  </Td>
                </ClickRow>
              );
            })}
          </Table>
        )}
      </Card>
      {!showArchived && items.length > 0 && <StockUsed ctx={ctx} items={items} />}
      <p className="mt-3 text-sm">
        <Link href={showArchived ? "/dashboard/inventory" : "/dashboard/inventory?archived=1"} className="text-stone-600 hover:underline">
          {showArchived ? t("stock.showActive") : t("stock.showArchived")}
        </Link>
      </p>

      <Card
        className="mt-6"
        title={t(showArchived ? "sup.archivedTitle" : "sup.title")}
        description={t("sup.desc")}
        action={<ButtonLink href="/dashboard/inventory/suppliers/new" variant="secondary">+ {t("sup.new")}</ButtonLink>}
      >
        {listed.length === 0 ? (
          <EmptyState title={t(showArchived ? "sup.emptyArchived" : "sup.empty")}>{showArchived ? null : t("sup.emptyBody")}</EmptyState>
        ) : (
          <Table head={[t("sup.supplier"), t("sup.lastPurchase"), t("sales.due")]}>
            {listed.map((s) => (
              <ClickRow key={s.id} href={`/dashboard/inventory/suppliers/${s.id}`}>
                <Td>
                  <Link href={`/dashboard/inventory/suppliers/${s.id}`} className="font-medium text-emerald-700 hover:underline">{s.name}</Link>
                  {s.phone && <span className="block text-xs text-stone-500">{s.phone}</span>}
                </Td>
                <Td>{s.last_purchase ? f.date(s.last_purchase) : "—"}</Td>
                <Td className={`font-medium tabular-nums ${Number(s.due) > 0 ? "text-red-700" : "text-stone-600"}`}>
                  {Number(s.due) < 0 ? `${t("sales.advance")} ${money(-Number(s.due))}` : money(Number(s.due))}
                </Td>
              </ClickRow>
            ))}
          </Table>
        )}
      </Card>
      <p className="mt-3 text-xs text-stone-500">{t("stock.financeNote")}</p>
    </>
  );
}
