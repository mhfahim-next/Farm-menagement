import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import { ButtonLink, Card, EmptyState, Input, Select, Table, Td } from "@/components/ui";
import { STAFF } from "@/lib/auth";
import { FEED_PARTS, kgPerUnit } from "@/lib/feed-stock";
import type { loadFeedStock } from "@/lib/feed-stock-data";
import type { I18n } from "@/lib/i18n/core";
import type { Role } from "@/lib/types";
import { saveFeedStock, takeFeedToday } from "./actions";

/** The day's feed off the stock: by a button, or by itself once the owner has allowed it. */
export function FeedStockCard({ i18n, stock, role }: { i18n: I18n; stock: Awaited<ReturnType<typeof loadFeedStock>>; role: Role }) {
  const { t, f } = i18n;
  const { items, links, uses, taken, auto, approvedAt } = stock;
  const owner = role === "owner";
  return (
    <Card className="mt-6 print:hidden" title={t("feedStock.title")} description={t("feedStock.desc")}>
      {items.length === 0 ? (
        <EmptyState title={t("feedStock.noItems")}>
          <ButtonLink href="/dashboard/inventory/new" className="mt-3">{t("stock.newItem")}</ButtonLink>
        </EmptyState>
      ) : (
        <div className="grid gap-4">
          <p className={`rounded-lg px-3 py-2 text-sm ${auto ? "bg-emerald-50 text-emerald-800" : "bg-stone-50 text-stone-700"}`} data-testid="feed-auto">
            {auto ? t("feedStock.autoOn", { date: approvedAt ? f.date(approvedAt.slice(0, 10)) : "" }) : t("feedStock.autoOff")}
          </p>
          {uses.length > 0 && (
            <Table head={[t("feedStock.item"), t("feedStock.need"), t("feedStock.onHand")]}>
              {uses.map((u) => {
                const unit = t(`stock.unit.${u.item.unit}`);
                return (
                  <tr key={u.item.id}>
                    <Td>
                      <span className="font-medium">{u.item.name}</span>
                      <span className="block text-xs text-stone-500">
                        {t(`feed.${u.part}`)} · {f.number(u.share)}%
                      </span>
                    </Td>
                    <Td className="tabular-nums">
                      {f.number(u.need, 2)} {unit}
                      {taken.length === 0 && u.take < u.need && <span className="block text-xs text-red-700">{t("feedStock.short", { n: `${f.number(u.take, 2)} ${unit}` })}</span>}
                    </Td>
                    <Td className="tabular-nums">
                      {f.number(Number(u.item.on_hand), 2)} {unit}
                    </Td>
                  </tr>
                );
              })}
            </Table>
          )}
          {taken.length > 0 ? (
            <p role="status" className="text-sm font-medium text-emerald-800">✓ {t("feedStock.doneToday")}</p>
          ) : uses.length > 0 ? (
            STAFF.includes(role) && <ConfirmForm action={takeFeedToday} fields={{}} label={t("feedStock.take")} variant="primary" />
          ) : (
            !owner && <p className="text-sm text-stone-600">{t("feedStock.notSet")}</p>
          )}

          {owner ? (
            <details className="rounded-lg border border-stone-200 p-4" open={links.length === 0}>
              <summary className="cursor-pointer text-sm font-semibold text-emerald-800">{t("feedStock.setup")}</summary>
              <ActionForm action={saveFeedStock} submitLabel={t("feedStock.save")} className="mt-3 grid gap-3">
                <p className="text-xs text-stone-500">{t("feedStock.setupHint")}</p>
                {items.map((i) => {
                  const link = links.find((l) => l.item_id === i.id);
                  const usable = kgPerUnit(i) !== null;
                  return (
                    <div key={i.id} className="grid grid-cols-[1fr_auto_5rem] items-center gap-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{i.name}</span>
                        {!usable && <span className="block text-xs text-amber-800">{t("feedStock.needsKg")}</span>}
                      </span>
                      <Select
                        name={`part_${i.id}`}
                        aria-label={i.name}
                        defaultValue={link?.part ?? ""}
                        disabled={!usable}
                        options={[{ value: "", label: t("feedStock.notUsed") }, ...FEED_PARTS.map((p) => ({ value: p, label: t(`feed.${p}`) }))]}
                      />
                      <Input name={`share_${i.id}`} aria-label={`${i.name} · ${t("feedStock.share")}`} type="number" min="1" max="100" step="0.1" inputMode="decimal" defaultValue={link?.share ?? ""} placeholder="100%" disabled={!usable} />
                    </div>
                  );
                })}
                <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <input type="checkbox" name="auto" defaultChecked={auto} className="mt-1 accent-emerald-700" />
                  <span>
                    <span className="block font-medium">{t("feedStock.allow")}</span>
                    <span className="block text-xs">{t("feedStock.allowHint")}</span>
                  </span>
                </label>
              </ActionForm>
            </details>
          ) : (
            <p className="text-xs text-stone-500">{t("feedStock.onlyOwner")}</p>
          )}
        </div>
      )}
    </Card>
  );
}
