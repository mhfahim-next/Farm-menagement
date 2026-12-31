import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ActionForm } from "@/components/action-form";
import { ButtonLink, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { MOVE_TYPES, type MoveType, type StockItem } from "@/lib/trade";
import { PurchaseForm } from "../purchase-form";
import { ReturnFields } from "../return-fields";
import { addMove, addPurchase } from "../actions";
import { moduleAllowed } from "@/lib/modules";
import { keepsPoultry } from "@/lib/modules";
import { FeedDayForm } from "@/components/feed-day-form";
import { byHabit, feedDays, type UseRow } from "@/lib/feed-day";
import { loadPrices } from "@/lib/stock-use-data";
import { DateInput } from "@/components/date-input";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("stock.title") };
}

export default async function StockMovePage({ searchParams }: PageProps<"/dashboard/inventory/move">) {
  const { supabase, farm } = await requireRole(STAFF);
  const { t, f, options } = await getI18n();
  const sp = await searchParams;
  const type: MoveType = MOVE_TYPES.find((x) => x === sp.type) ?? "purchase";
  const preset = typeof sp.item === "string" ? sp.item : "";

  const presetSupplier = typeof sp.supplier === "string" ? sp.supplier : "";

  const [{ data }, { data: flockRows }, { data: supplierRows }] = await Promise.all([
    supabase.from("inventory_stock").select("*").eq("farm_id", farm.id).eq("archived", false).order("name"),
    keepsPoultry(farm)
      ? supabase.from("flocks").select("id, name").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null).order("name")
      : Promise.resolve({ data: [] }),
    type === "purchase" || type === "return"
      ? supabase.from("supplier_balances").select("id, name, due").eq("farm_id", farm.id).eq("archived", false).order("name")
      : Promise.resolve({ data: [] }),
  ]);
  const suppliers = ((supplierRows ?? []) as { id: string; name: string; due: number }[]).map((x) => ({ ...x, due: Number(x.due) }));
  const items = (data ?? []) as StockItem[];
  const feeds = items.filter((i) => i.kind === "feed" || i.kind === "supplement");
  // All feeds at once, unless one item was picked or somebody wants the one-by-one form (medicine and the rest).
  const allFeeds = type === "use" && !preset && sp.one !== "1" && feeds.length > 0;
  const [{ data: used }, { data: auto }, prices] = allFeeds
    ? await Promise.all([
        // Written down by hand or by the cattle's feed plan; what flocks and treatments take is kept on their own pages.
        supabase.from("inventory_moves").select("id, item_id, move_date, quantity").eq("farm_id", farm.id).eq("move_type", "use").is("log_id", null).is("health_id", null).gte("move_date", today(-60)),
        supabase.from("cattle_feed_stock").select("auto").eq("farm_id", farm.id).maybeSingle(),
        loadPrices({ supabase, farm }),
      ])
    : [{ data: [] }, { data: null }, null];
  const days = feedDays((used ?? []) as UseRow[]);
  const flocks = (flockRows ?? []) as { id: string; name: string }[];
  const modules = options("txn_module").filter(
    (m) => moduleAllowed(farm, m.value),
  );
  const selected = items.find((i) => i.id === preset);
  const back = presetSupplier ? `/dashboard/inventory/suppliers/${presetSupplier}` : selected ? `/dashboard/inventory/${selected.id}` : "/dashboard/inventory";
  const unitOf = (i: StockItem) => t(`stock.unit.${i.unit}`);

  return (
    <>
      <PageHeader
        title={allFeeds ? t("feedDay.title") : t(`stock.moveTitle.${type}`)}
        description={allFeeds ? t("feedDay.desc") : t(`stock.moveDesc.${type}`)}
        action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <nav aria-label={t("stock.title")} className="mb-4 inline-flex rounded-lg border border-stone-300 p-0.5 text-sm">
        {MOVE_TYPES.map((x) => (
          <Link
            key={x}
            href={`/dashboard/inventory/move?type=${x}${preset ? `&item=${preset}` : ""}${presetSupplier ? `&supplier=${presetSupplier}` : ""}`}
            aria-current={x === type ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 font-medium ${x === type ? "bg-emerald-700 text-white" : "text-stone-600 hover:bg-stone-100"}`}
          >
            {t(`stock.moveTab.${x}`)}
          </Link>
        ))}
      </nav>

      <Card className="max-w-xl">
        {items.length === 0 ? (
          <EmptyState title={t("stock.empty")}>
            <ButtonLink href="/dashboard/inventory/new" className="mt-3">{t("stock.newItem")}</ButtonLink>
          </EmptyState>
        ) : allFeeds ? (
          <FeedDayForm
            items={byHabit(feeds, days).map((i) => ({ id: i.id, name: i.name, unit: i.unit, on_hand: Number(i.on_hand), prices: prices?.get(i.id) ?? [] }))}
            days={days}
            modules={modules.map(({ value, label }) => ({ value, label }))}
            currency={farm.currency}
            today={today()}
            yesterday={today(-1)}
            autoOn={auto?.auto === true}
          />
        ) : type === "purchase" ? (
          <PurchaseForm
            action={addPurchase}
            farmId={farm.id}
            currency={farm.currency}
            items={items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, on_hand: Number(i.on_hand) }))}
            suppliers={suppliers}
            today={today()}
            presetItem={preset}
            presetSupplier={presetSupplier}
            successHref={presetSupplier ? back : "/dashboard/inventory"}
          />
        ) : (
          <ActionForm action={addMove} submitLabel={t("common.save")} successHref={back} key={type}>
            <input type="hidden" name="move_type" value={type} />
            <Field label={t("stock.colItem")}>
              <Select
                name="item_id"
                defaultValue={preset}
                required
                options={[
                  { value: "", label: t("stock.pickItem") },
                  ...items.map((i) => ({ value: i.id, label: `${i.name} · ${f.number(Number(i.on_hand), 2)} ${unitOf(i)}` })),
                ]}
              />
            </Field>
            <Field label={t("common.date")}>
              <DateInput name="move_date" defaultValue={today()} max={today()} required />
            </Field>

            {type === "return" && <ReturnFields currency={farm.currency} suppliers={suppliers} supplier={presetSupplier} />}
            {type === "use" && (
              <>
                <Field label={t("stock.useQty")} hint={selected ? t("stock.inStock", { n: `${f.number(Number(selected.on_hand), 2)} ${unitOf(selected)}` }) : undefined}>
                  <Input name="quantity" type="number" min="0.001" step="0.001" inputMode="decimal" required />
                </Field>
                <Field label={t("stock.usedFor")}>
                  <Select name="module" defaultValue={selected?.module ?? "general"} options={modules} />
                </Field>
                {flocks.length > 0 && (
                  <Field label={t("stock.flockOptional")}>
                    <Select name="flock_id" options={[{ value: "", label: "—" }, ...flocks.map((x) => ({ value: x.id, label: x.name }))]} />
                  </Field>
                )}
              </>
            )}
            {type === "adjust" && (
              <Field label={t("stock.counted")} hint={t("stock.countedHint")}>
                <Input name="counted" type="number" min="0" step="0.001" inputMode="decimal" required />
              </Field>
            )}
            <Field label={t("common.notes")}>
              <Input name="notes" maxLength={500} />
            </Field>
          </ActionForm>
        )}
      </Card>
      {type === "use" && !preset && feeds.length > 0 && (
        <p className="mt-4 text-sm">
          <Link href={`/dashboard/inventory/move?type=use${allFeeds ? "&one=1" : ""}`} className="font-medium text-emerald-700 hover:underline">
            {t(allFeeds ? "feedDay.oneByOne" : "feedDay.allAtOnce")}
          </Link>
        </p>
      )}
    </>
  );
}
