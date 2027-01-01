import type { Metadata } from "next";
import { DueList } from "@/components/due-list";
import { LinkTabs } from "@/components/link-tabs";
import Link from "@/components/local-link";
import { ButtonLink, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { READERS, requireRole, STAFF } from "@/lib/auth";
import { salesTotals } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import type { Buyer, Sale } from "@/lib/trade";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.buyers") };
}

/** Everyone the farm sells to: their phone, the last sale and what they still have to pay. */
export default async function BuyersPage({ searchParams }: PageProps<"/dashboard/buyers">) {
  const { supabase, farm, role } = await requireRole(READERS);
  const { t, f } = await getI18n();
  const sp = await searchParams;
  const archived = sp.archived === "1";
  const canWrite = STAFF.includes(role);
  const month = today().slice(0, 7);

  const [{ data, error }, { data: saleRows, error: saleError }, { data: payRows, error: payError }] = await Promise.all([
    supabase.from("buyer_balances").select("*").eq("farm_id", farm.id).order("due", { ascending: false }).order("name"),
    supabase.from("sales").select("*").eq("farm_id", farm.id).gte("sale_date", `${month}-01`).lte("sale_date", today()),
    supabase.from("buyer_payments").select("*").eq("farm_id", farm.id).gte("pay_date", `${month}-01`).lte("pay_date", today()),
  ]);
  const wrong = error ?? saleError ?? payError;
  if (wrong) throw new Error(wrong.message);

  const all = ((data ?? []) as Buyer[])
    // One that is archived stays in sight while money is still due.
    .filter((b) => (archived ? b.archived : !b.archived || Number(b.due) !== 0))
    .map((b) => ({ ...b, due: Number(b.due) }));
  const owing = all.filter((b) => b.due > 0);
  const onlyDue = !archived && sp.show === "due";
  const shown = onlyDue ? owing : all;
  const money = (n: number) => f.money(n, farm.currency);
  const total = salesTotals((saleRows ?? []) as Sale[], (payRows ?? []) as { pay_date: string; amount: number }[]);
  const advance = all.reduce((s, b) => s + Math.max(0, -b.due), 0);
  const sales = `/dashboard/sales?month=${month}`;

  return (
    <>
      <PageHeader
        title={t(archived ? "sales.archivedBuyers" : "nav.buyers")}
        description={t("sales.buyersPageDesc")}
        action={canWrite && <ButtonLink href="/dashboard/buyers/new">+ {t("sales.newBuyer")}</ButtonLink>}
      />

      {!archived && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3" data-testid="buyer-totals">
          <StatCard
            label={t("sales.duesTotal")}
            value={money(owing.reduce((s, b) => s + b.due, 0))}
            tone={owing.length ? "warn" : "good"}
            hint={advance > 0 ? t("sales.advanceGot", { amount: money(advance) }) : owing.length ? t("sales.buyersOwe", { n: f.number(owing.length) }) : undefined}
          />
          <StatCard href={sales} label={t("sales.salesMonth")} value={money(total.sold)} />
          <StatCard href={sales} label={t("sales.gotMonth")} value={money(total.received)} tone="good" hint={t("sales.gotMonthHint")} />
        </div>
      )}

      <Card>
        {!archived && owing.length > 0 && (
          <div className="mb-3">
            <LinkTabs
              label={t("nav.buyers")}
              tabs={[
                { href: "/dashboard/buyers", label: t("sup.groupAll"), active: !onlyDue },
                { href: "/dashboard/buyers?show=due", label: t("sales.onlyDue", { n: f.number(owing.length) }), active: onlyDue },
              ]}
            />
          </div>
        )}
        {shown.length === 0 ? (
          <EmptyState title={t(archived ? "sales.noArchivedBuyers" : onlyDue ? "sup.clear" : "sales.noBuyers")}>{archived || onlyDue ? null : t("sales.noBuyersBody")}</EmptyState>
        ) : (
          <DueList
            testId="buyer-list"
            tone="text-amber-800"
            money={money}
            t={t}
            rows={shown.map((b) => ({
              id: b.id,
              name: b.name,
              href: `/dashboard/buyers/${b.id}`,
              phone: b.phone,
              detail: b.last_sale ? `${t("sales.lastSale")} ${f.date(b.last_sale)}` : t("sales.neverSold"),
              due: b.due,
              action: canWrite ? { href: `/dashboard/sales/payment?buyer=${b.id}&from=list`, label: t("sales.gotMoney") } : undefined,
            }))}
          />
        )}
      </Card>
      <p className="mt-3 text-sm">
        <Link href={archived ? "/dashboard/buyers" : "/dashboard/buyers?archived=1"} className="text-stone-600 hover:underline">
          {t(archived ? "sales.activeBuyers" : "sales.archivedBuyers")}
        </Link>
      </p>
    </>
  );
}
