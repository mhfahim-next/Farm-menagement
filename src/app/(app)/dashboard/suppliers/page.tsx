import type { Metadata } from "next";
import { DueList } from "@/components/due-list";
import { LinkTabs } from "@/components/link-tabs";
import Link from "@/components/local-link";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { READERS, requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { SUPPLIER_GROUPS, supplierFacts, type SupplierMove } from "@/lib/suppliers";
import type { ItemKind, Supplier } from "@/lib/trade";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.suppliers") };
}

type MoveRow = Omit<SupplierMove, "kind"> & { inventory_items: { kind: ItemKind } | null };

/** Everyone the farm buys from: what they sell, their phone and what they are owed. */
export default async function SuppliersPage({ searchParams }: PageProps<"/dashboard/suppliers">) {
  const { supabase, farm, role } = await requireRole(READERS);
  const { t, f } = await getI18n();
  const sp = await searchParams;
  const archived = sp.archived === "1";
  const canWrite = STAFF.includes(role);

  const [{ data, error }, { data: moveRows, error: moveError }] = await Promise.all([
    supabase.from("supplier_balances").select("*").eq("farm_id", farm.id).order("due", { ascending: false }).order("name"),
    supabase
      .from("inventory_moves")
      .select("id, supplier_id, move_type, move_date, total_cost, paid_amount, due_date, created_at, inventory_items(kind)")
      .eq("farm_id", farm.id)
      .in("move_type", ["purchase", "return"])
      .not("supplier_id", "is", null),
  ]);
  if (error || moveError) throw new Error((error ?? moveError)!.message);

  const moves = new Map<string, SupplierMove[]>();
  for (const { inventory_items, ...m } of (moveRows ?? []) as unknown as MoveRow[]) {
    const list = moves.get(m.supplier_id!) ?? [];
    list.push({ ...m, kind: inventory_items?.kind ?? "other" });
    moves.set(m.supplier_id!, list);
  }
  const range = { until: today(7), monthStart: `${today().slice(0, 7)}-01` };
  const all = ((data ?? []) as Supplier[])
    // One that is archived stays in sight while money is still owed.
    .filter((s) => (archived ? s.archived : !s.archived || Number(s.due) !== 0))
    .map((s) => ({ ...s, due: Number(s.due), ...supplierFacts(Number(s.due), moves.get(s.id) ?? [], range) }));
  const groups = SUPPLIER_GROUPS.filter((g) => all.some((s) => s.groups.includes(g)));
  const group = groups.find((g) => g === sp.group);
  const shown = group ? all.filter((s) => s.groups.includes(group)) : all;

  const money = (n: number) => f.money(n, farm.currency);
  const sum = (pick: (s: (typeof all)[number]) => number) => shown.reduce((n, s) => n + pick(s), 0);
  const owed = sum((s) => Math.max(0, s.due));
  const advance = sum((s) => Math.max(0, -s.due));
  const soon = sum((s) => s.soon);

  return (
    <>
      <PageHeader
        title={t(archived ? "sup.archivedTitle" : "nav.suppliers")}
        description={t("sup.desc")}
        action={canWrite && <ButtonLink href="/dashboard/suppliers/new">+ {t("sup.new")}</ButtonLink>}
      />

      {!archived && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3" data-testid="supplier-totals">
          <StatCard label={t("sup.totalDue")} value={money(owed)} tone={owed > 0 ? "bad" : "good"} hint={advance > 0 ? t("sup.advanceGiven", { amount: money(advance) }) : undefined} />
          <StatCard label={t("sup.dueSoon")} value={money(soon)} tone={soon > 0 ? "warn" : "default"} hint={t("sup.dueSoonHint")} />
          <StatCard label={t("sup.monthBought")} value={money(sum((s) => s.bought))} />
        </div>
      )}

      <Card>
        {!archived && groups.length > 1 && (
          <div className="mb-3">
            <LinkTabs
              label={t("nav.suppliers")}
              tabs={[
                { href: "/dashboard/suppliers", label: t("sup.groupAll"), active: !group },
                ...groups.map((g) => ({ href: `/dashboard/suppliers?group=${g}`, label: t(`sup.group.${g}`), active: g === group })),
              ]}
            />
          </div>
        )}
        {shown.length === 0 ? (
          <EmptyState title={t(archived ? "sup.emptyArchived" : "sup.empty")}>{archived ? null : t("sup.emptyBody")}</EmptyState>
        ) : (
          <DueList
            testId="supplier-list"
            tone="text-red-700"
            money={money}
            t={t}
            rows={shown.map((s) => ({
              id: s.id,
              name: s.name,
              href: `/dashboard/suppliers/${s.id}`,
              badges: s.groups.map((g) => (
                <Badge key={g} tone={g === "feed" ? "green" : g === "medicine" ? "blue" : "default"}>{t(`sup.group.${g}`)}</Badge>
              )),
              phone: s.phone,
              detail: s.last_purchase ? `${t("sup.lastPurchase")} ${f.date(s.last_purchase)}` : t("sup.neverBought"),
              due: s.due,
              action: canWrite ? { href: `/dashboard/suppliers/pay?supplier=${s.id}&from=list`, label: t("sup.payShort") } : undefined,
            }))}
          />
        )}
      </Card>
      <p className="mt-3 text-sm">
        <Link href={archived ? "/dashboard/suppliers" : "/dashboard/suppliers?archived=1"} className="text-stone-600 hover:underline">
          {t(archived ? "sup.showActive" : "sup.archivedTitle")}
        </Link>
      </p>
    </>
  );
}
