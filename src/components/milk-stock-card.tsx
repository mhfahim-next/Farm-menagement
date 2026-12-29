import "server-only";
import { ButtonLink, Card, EmptyState, Table, Td } from "@/components/ui";
import { STAFF, type FarmContext } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { loadMilkStock } from "@/lib/milk-stock-data";

/** Milk in stock on the milk page: how much there is now, and each day's opening, in, out and closing. */
export async function MilkStockCard({ ctx }: { ctx: FarmContext }) {
  const { t, f } = await getI18n();
  const stock = await loadMilkStock(ctx);
  const staff = STAFF.includes(ctx.role);
  if (stock === undefined || (stock === null && !staff)) return null;
  if (!stock) {
    return (
      <Card className="mt-6" title={t("mstock.title")} description={t("mstock.intro")}>
        <ButtonLink href="/dashboard/milk/stock" data-testid="milk-stock-setup">{t("cash.startButton")}</ButtonLink>
      </Card>
    );
  }
  const n = (v: number) => f.number(v, 1);
  const num = "text-right tabular-nums";
  const right = (label: string) => <span className="block text-right">{label}</span>;
  return (
    <Card
      className="mt-6"
      title={t("mstock.title")}
      description={t("mstock.cardDesc")}
      action={staff && <ButtonLink href="/dashboard/milk/stock" variant="secondary">{t("mstock.open")}</ButtonLink>}
    >
      <p className="mb-4 rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-600">
        {t("mstock.now")} <span className="ml-1 text-xl font-bold tabular-nums text-stone-900" data-testid="milk-stock-now">{t("common.litersShort", { n: n(stock.now) })}</span>
      </p>
      {stock.days.length === 0 ? (
        <EmptyState title={t("mstock.none")} />
      ) : (
        <Table head={[t("common.date"), right(t("mstock.before")), right(t("mstock.made")), right(t("mstock.sold")), right(t("mstock.used")), right(t("mstock.left"))]}>
          {stock.days.slice(-30).reverse().map((d) => (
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
