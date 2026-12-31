import "server-only";
import Link from "@/components/local-link";
import { ButtonLink, Card, EmptyState, Table, Td } from "@/components/ui";
import { MANAGERS, STAFF, type FarmContext } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { milkStockBetween } from "@/lib/milk-stock";
import { loadMilkStock } from "@/lib/milk-stock-data";

const PAGE = "/dashboard/milk/stock";

/** Milk in stock on the milk page: how much there is now, what can be done with it, and each day of the month. */
export async function MilkStockCard({ ctx, range }: { ctx: FarmContext; range: { from: string; to: string } }) {
  const { t, f } = await getI18n();
  const stock = await loadMilkStock(ctx);
  const staff = STAFF.includes(ctx.role);
  if (stock === undefined || (stock === null && !staff)) return null;
  if (!stock) {
    return (
      <Card className="mt-6" title={t("mstock.title")} description={t("mstock.intro")}>
        <ButtonLink href={`${PAGE}?do=start`} data-testid="milk-stock-setup">{t("cash.startButton")}</ButtonLink>
      </Card>
    );
  }
  const n = (v: number) => f.number(v, 1);
  const num = "text-right tabular-nums";
  const right = (label: string) => <span className="block text-right">{label}</span>;
  const days = milkStockBetween(stock.start, stock.litres, stock.days, range, today()).reverse();
  return (
    <Card className="mt-6" title={t("mstock.title")} description={t("mstock.cardDesc")}>
      <p className="mb-4 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600">
        {t("mstock.now")} <span className="ml-1 text-xl font-bold tabular-nums text-stone-900" data-testid="milk-stock-now">{t("common.litersShort", { n: n(stock.now) })}</span>
      </p>
      {staff && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {([["use", "🏠", "mstock.useTitle", "mstock.useHint"], ["count", "📏", "mstock.countTitle", "mstock.countHint"]] as const).map(([what, icon, title, hint]) => (
            <Link key={what} href={`${PAGE}?do=${what}`} data-testid={`milk-stock-${what}`} className="flex items-center gap-3 rounded-lg border border-stone-300 px-4 py-3 hover:border-emerald-600 hover:bg-emerald-50">
              <span aria-hidden className="text-2xl">{icon}</span>
              <span className="flex-1">
                <span className="block font-semibold text-stone-900">{t(title)}</span>
                <span className="block text-sm text-stone-500">{t(hint)}</span>
              </span>
              <span aria-hidden className="text-stone-400">›</span>
            </Link>
          ))}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <span className="text-stone-600" data-testid="milk-stock-since">{t("mstock.since", { date: f.date(stock.start), l: t("common.litersShort", { n: n(stock.litres) }) })}</span>
        {MANAGERS.includes(ctx.role) && (
          <Link href={`${PAGE}?do=start`} data-testid="milk-stock-start" className="inline-flex min-h-9 items-center font-semibold text-emerald-700 hover:underline">
            {t("mstock.changeStart")} →
          </Link>
        )}
      </div>
      {days.length === 0 ? (
        <EmptyState title={t("mstock.beforeStart", { date: f.date(stock.start) })} />
      ) : stock.days.length === 0 ? (
        <EmptyState title={t("mstock.none")} />
      ) : (
        <Table head={[t("common.date"), right(t("mstock.before")), right(t("mstock.made")), right(t("mstock.sold")), right(t("mstock.used")), right(t("mstock.left"))]}>
          {days.map((d) => (
            <tr key={d.day}>
              <Td>{f.date(d.day)}</Td>
              <Td className={num}>{n(d.opening)}</Td>
              <Td className={`${num} text-emerald-700`}>{n(d.made)}</Td>
              <Td className={num}>{n(d.sold)}</Td>
              <Td className={num}>
                {n(d.used)}
                {d.counted !== 0 && <span className="block text-xs text-stone-500">{t("mstock.kind.count")}: {d.counted > 0 ? "+" : "−"}{n(Math.abs(d.counted))}</span>}
              </Td>
              <Td className={`${num} font-medium`}>{n(d.closing)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
