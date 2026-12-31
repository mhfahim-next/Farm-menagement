import "server-only";
import Link from "@/components/local-link";
import { ButtonLink, Card } from "@/components/ui";
import { STAFF, type FarmContext } from "@/lib/auth";
import { priceOn, usedLately, type UseRow } from "@/lib/feed-day";
import { monthStart, today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { loadPrices } from "@/lib/stock-use-data";
import type { StockItem } from "@/lib/trade";

/** On the stock page: what was used yesterday, today and this month, item by item, and what it was worth. */
export async function StockUsed({ ctx, items }: { ctx: FarmContext; items: StockItem[] }) {
  const { supabase, farm, role } = ctx;
  const { t, f } = await getI18n();
  const [now, before, month] = [today(), today(-1), monthStart()];
  const [{ data, error }, prices] = await Promise.all([
    supabase
      .from("inventory_moves")
      .select("id, item_id, move_date, quantity")
      .eq("farm_id", farm.id)
      .eq("move_type", "use")
      .gte("move_date", before < month ? before : month)
      .lte("move_date", now),
    loadPrices(ctx),
  ]);
  if (error) throw new Error(error.message);
  const moves = (data ?? []) as UseRow[];
  const at = { today: now, yesterday: before, month };
  const used = usedLately(moves, at);
  // The same sums in money, each day at the last price paid by then.
  const worth = usedLately(moves.map((m) => ({ ...m, quantity: Number(m.quantity) * (priceOn(prices.get(m.item_id), m.move_date) ?? 0) })), at);
  const rows = items.flatMap((i) => (used[i.id] ? [{ i, ...used[i.id], worth: worth[i.id] }] : [])).sort((a, b) => b.worth.month - a.worth.month || a.i.name.localeCompare(b.i.name));
  const total = (k: "yesterday" | "today" | "month") => rows.reduce((s, r) => s + r.worth[k], 0);
  const money = (n: number) => (n > 0 ? f.money(n, farm.currency) : "—");
  const num = "py-2.5 pl-3 text-right align-top tabular-nums";
  return (
    <Card
      className="mt-6"
      title={t("stockUsed.title")}
      description={t("stockUsed.desc")}
      action={STAFF.includes(role) && <ButtonLink href="/dashboard/inventory/move?type=use" variant="secondary">− {t("stock.addUse")}</ButtonLink>}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-stone-500">{t("stockUsed.none")}</p>
      ) : (
        <table className="w-full text-sm" data-testid="stock-used">
          <thead>
            <tr className="border-b border-stone-200 text-xs text-stone-500">
              <th className="py-2 text-left font-medium">{t("stock.colItem")}</th>
              {(["yesterday", "today", "month"] as const).map((k) => (
                <th key={k} className="py-2 pl-3 text-right font-medium">{t(k === "month" ? "reports.preset.thisMonth" : `reports.preset.${k}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.i.id}>
                <td className="py-2.5 align-top [overflow-wrap:anywhere]">
                  <Link href={`/dashboard/inventory/${r.i.id}`} className="font-medium text-emerald-700 hover:underline">{r.i.name}</Link>
                  <span className="block text-xs text-stone-500">{t(`stock.unit.${r.i.unit}`)}</span>
                </td>
                <td className={num}>{r.yesterday ? f.number(r.yesterday, 2) : "—"}</td>
                <td className={num}>{r.today ? f.number(r.today, 2) : "—"}</td>
                <td className={`${num} font-semibold`}>
                  {f.number(r.month, 2)}
                  {r.worth.month > 0 && <span className="block text-xs font-normal text-stone-500">{money(r.worth.month)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-stone-300 font-semibold">
              <td className="py-2.5">{t("stockUsed.worth")}</td>
              <td className={num}>{money(total("yesterday"))}</td>
              <td className={num}>{money(total("today"))}</td>
              <td className={num}>{money(total("month"))}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </Card>
  );
}
