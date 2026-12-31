import "server-only";
// What the overview's widgets read. Each is cached for one page, so two widgets that need the same rows ask once.
import { cache } from "react";
import { MANAGERS, requireFarm } from "@/lib/auth";
import { addMonths } from "@/lib/bill";
import { loadBreedingBoard, loadDryCows } from "@/lib/breeding-data";
import { cashSheet, cashStart } from "@/lib/cash";
import { monthStart, today } from "@/lib/format";
import { dueItems, dueLabel } from "@/lib/health";
import { getI18n } from "@/lib/i18n/server";
import { breedsAnimals } from "@/lib/modules";
import type { MonthSummary } from "@/lib/profit";
import { loadStaffLedgers } from "@/lib/staff-ledger-data";
import { withUsedDays } from "@/lib/stock-use-data";
import { isLow, lotsLeft, type StockItem } from "@/lib/trade";
import { soldAnimals, type AnimalSale } from "@/lib/report-sums";
import type { FlockStats, HealthRecord } from "@/lib/types";

async function read<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

/** The person's own layout; null when they never made one, undefined when the database doesn't have this part yet. */
export const loadLayout = cache(async (): Promise<string[] | null | undefined> => {
  const { supabase, farm, user } = await requireFarm();
  const { data, error } = await supabase.from("dashboard_layouts").select("widgets").eq("farm_id", farm.id).eq("user_id", user.id).maybeSingle();
  if (error?.code === "PGRST205" || error?.code === "42P01") return undefined;
  if (error) throw new Error(error.message);
  return (data?.widgets as string[] | undefined) ?? null;
});

export type MilkRow = { cattle_id: string | null; record_date: string; quantity_liters: number };
/** Milk of the last `days` days, today included. */
export const milkOf = cache(async (days: number) => {
  const { supabase, farm } = await requireFarm();
  return read<MilkRow>(supabase.from("milk_records").select("cattle_id, record_date, quantity_liters").eq("farm_id", farm.id).gte("record_date", today(1 - days)).lte("record_date", today()));
});

export const eggsOf = cache(async (days: number) => {
  const { supabase, farm } = await requireFarm();
  return read<{ log_date: string; eggs_collected: number }>(supabase.from("flock_daily_logs").select("log_date, eggs_collected").eq("farm_id", farm.id).gte("log_date", today(1 - days)).lte("log_date", today()));
});

/** This month and the eleven before it. */
export const yearOfMonths = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const from = `${addMonths(today().slice(0, 7), -11)}-01`;
  return (await read<MonthSummary>(supabase.rpc("farm_monthly_summary", { p_farm: farm.id, p_from: from, p_to: today() }))).sort((a, b) => a.month.localeCompare(b.month));
});

/** Cash and bank together this evening; null when the farm doesn't count its money. */
export const moneyNow = cache(async () => {
  const ctx = await requireFarm();
  const start = await cashStart(ctx);
  if (!start || start.start_date > today()) return { started: start !== null, days: null };
  const [day] = await cashSheet(ctx, today(), today());
  return { started: true, days: day ?? null };
});

export const owing = cache(async () => {
  const { supabase, farm } = await requireFarm();
  return read<{ id: string; name: string; due: number }>(supabase.from("buyer_balances").select("id, name, due").eq("farm_id", farm.id).gt("due", 0).order("due", { ascending: false }));
});

export const owed = cache(async () => {
  const { supabase, farm } = await requireFarm();
  return read<{ id: string; name: string; due: number }>(supabase.from("supplier_balances").select("id, name, due").eq("farm_id", farm.id).gt("due", 0).order("due", { ascending: false }));
});

export const soldToday = cache(async () => {
  const { supabase, farm } = await requireFarm();
  return read<{ amount: number; paid_amount: number; product: string; unit: string; quantity: number }>(supabase.from("sales").select("amount, paid_amount, product, unit, quantity").eq("farm_id", farm.id).eq("sale_date", today()));
});

/** Money buyers handed over this month: with a sale, and for older dues. */
export const receivedThisMonth = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const [sales, dues] = await Promise.all([
    read<{ paid_amount: number }>(supabase.from("sales").select("id, paid_amount").eq("farm_id", farm.id).gt("paid_amount", 0).gte("sale_date", monthStart()).lte("sale_date", today())),
    read<{ amount: number }>(supabase.from("buyer_payments").select("id, amount").eq("farm_id", farm.id).gte("pay_date", monthStart()).lte("pay_date", today())),
  ]);
  return { sales: sales.reduce((n, s) => n + Number(s.paid_amount), 0), dues: dues.reduce((n, p) => n + Number(p.amount), 0) };
});

/** Wages each worker still has to get, the most first. Only for the owner and managers. */
export const wagesDue = cache(async () => {
  const { supabase, farm, role } = await requireFarm();
  if (!MANAGERS.includes(role)) return [];
  const { data: staff, error } = await supabase.from("staff").select("*").eq("farm_id", farm.id).eq("active", true);
  if (error) throw new Error(error.message);
  const ledgers = await loadStaffLedgers(supabase, farm.id, staff, today());
  return staff
    .map((s) => ({ id: s.id as string, name: s.name as string, due: ledgers.get(s.id)?.balance ?? 0 }))
    .filter((s) => s.due > 0)
    .sort((a, b) => b.due - a.due);
});

type Entry = { txn_date: string; txn_type: "income" | "expense"; category: string; amount: number };
const entriesSince = cache(async (from: string) => {
  const { supabase, farm } = await requireFarm();
  return read<Entry>(supabase.from("finance_ledger").select("txn_date, txn_type, category, amount").eq("farm_id", farm.id).gte("txn_date", from));
});
export const thisMonthEntries = () => entriesSince(monthStart());
export const sixMonthsEntries = () => entriesSince(`${addMonths(today().slice(0, 7), -5)}-01`);

type Animal = { id: string; tag_number: string; name: string | null; category: string; species: string | null; is_fattening: boolean | null; date_of_birth: string | null };
export const herd = cache(async () => {
  const { supabase, farm } = await requireFarm();
  return read<Animal>(supabase.from("cattle").select("id, tag_number, name, category, species, is_fattening, date_of_birth").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null));
});

type Moved = { id: string; category: string; date_of_birth: string | null; mother_id: string | null; purchase_date: string | null; purchase_price: number | null; status: string; left_on: string | null };
const MOVED = "id, category, date_of_birth, mother_id, purchase_date, purchase_price, status, left_on";

/** Born on the farm this month (sold or dead since, too), and the calvings of the month. */
export const bornThisMonth = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const [young, calvings] = await Promise.all([
    read<Moved>(supabase.from("cattle").select(MOVED).eq("farm_id", farm.id).is("deleted_at", null).is("purchase_date", null).gte("date_of_birth", monthStart()).lte("date_of_birth", today())),
    read<{ cattle_id: string; event_date: string }>(supabase.from("breeding_events").select("cattle_id, event_date").eq("farm_id", farm.id).eq("event_type", "calving").gte("event_date", monthStart()).lte("event_date", today())),
  ]);
  return { young, calvings };
});

export const boughtThisMonth = cache(async () => {
  const { supabase, farm } = await requireFarm();
  return read<Moved>(supabase.from("cattle").select(MOVED).eq("farm_id", farm.id).is("deleted_at", null).gte("purchase_date", monthStart()).lte("purchase_date", today()));
});

/** Animals sold this month, and what they were sold for: the same list as the monthly report. */
export const soldThisMonth = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const [animals, sales] = await Promise.all([
    read<Moved>(supabase.from("cattle").select(MOVED).eq("farm_id", farm.id).is("deleted_at", null).eq("status", "sold")),
    read<AnimalSale>(supabase.from("sales").select("id, sale_date, cattle_id, flock_id, module, unit, quantity, amount, paid_amount").eq("farm_id", farm.id).eq("product", "animal")),
  ]);
  return soldAnimals(animals, sales, { from: monthStart(), to: today() });
});

export const diedThisMonth = cache(async () => {
  const { supabase, farm } = await requireFarm();
  return read<Moved>(supabase.from("cattle").select(MOVED).eq("farm_id", farm.id).is("deleted_at", null).eq("status", "dead").gte("left_on", monthStart()).lte("left_on", today()));
});

/** Active flocks with their living birds. */
export const flocks = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const [list, stats] = await Promise.all([
    read<{ id: string; kind: string | null }>(supabase.from("flocks").select("id, kind").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null)),
    read<FlockStats>(supabase.from("flock_stats").select("*").eq("farm_id", farm.id)),
  ]);
  const live = new Map(stats.map((s) => [s.flock_id, s.current_count]));
  return list.map((x) => ({ layer: (x.kind ?? "layer") === "layer", birds: live.get(x.id) ?? 0 }));
});

export const stock = cache(async () => {
  const ctx = await requireFarm();
  return withUsedDays(ctx, await read<StockItem>(ctx.supabase.from("inventory_stock").select("*").eq("farm_id", ctx.farm.id).eq("archived", false).order("name")));
});
export const lowStock = async () => (await stock()).filter(isLow);

/** What is in store and expires within 30 days, or already has; the first to go first. */
export const expiring = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const [items, lots] = await Promise.all([
    stock(),
    read<{ item_id: string; quantity: number; expiry_date: string }>(supabase.from("inventory_moves").select("id, item_id, quantity, expiry_date").eq("farm_id", farm.id).eq("move_type", "purchase").not("expiry_date", "is", null)),
  ]);
  const until = today(30);
  return items
    .flatMap((item) => lotsLeft(Number(item.on_hand), lots.filter((l) => l.item_id === item.id)).map(({ lot, left }) => ({ item, left, on: lot.expiry_date })))
    .filter((x) => x.on <= until)
    .sort((x, y) => x.on.localeCompare(y.on));
});

/** Cash and bank for each of the last seven days (fewer when counting began later), oldest first. */
export const weekOfMoney = cache(async () => {
  const ctx = await requireFarm();
  const start = await cashStart(ctx);
  if (!start || start.start_date > today()) return [];
  return cashSheet(ctx, start.start_date > today(-6) ? start.start_date : today(-6), today());
});

/** What each buyer bought this month, the most first; null is everyone without a name. */
export const buyersThisMonth = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const [sales, buyers] = await Promise.all([
    read<{ buyer_id: string | null; amount: number }>(supabase.from("sales").select("id, buyer_id, amount").eq("farm_id", farm.id).gte("sale_date", monthStart()).lte("sale_date", today())),
    read<{ id: string; name: string }>(supabase.from("buyers").select("id, name").eq("farm_id", farm.id)),
  ]);
  const names = new Map(buyers.map((b) => [b.id, b.name]));
  const by = new Map<string | null, number>();
  for (const s of sales) by.set(s.buyer_id, (by.get(s.buyer_id) ?? 0) + Number(s.amount));
  return [...by].map(([id, amount]) => ({ name: id ? (names.get(id) ?? null) : null, amount })).sort((x, y) => y.amount - x.amount);
});

export const dryCows = cache(async () => loadDryCows(await requireFarm(), today()));

export const board = cache(async () => {
  const ctx = await requireFarm();
  return breedsAnimals(ctx.farm) ? loadBreedingBoard(ctx) : null;
});

/** Vaccines, checks, heats and births that need attention, most urgent first. */
export const reminders = cache(async () => {
  const { supabase, farm } = await requireFarm();
  const { t, o } = await getI18n();
  const [animals, schedule, breeding] = await Promise.all([
    herd(),
    read<HealthRecord>(supabase.from("health_records").select("*").eq("farm_id", farm.id).not("next_due_date", "is", null)),
    board(),
  ]);
  const names = new Map(animals.map((c) => [c.id, `${c.tag_number}${c.name ? ` · ${c.name}` : ""}`]));
  return [
    // Only active animals: sold or dead ones shouldn't raise reminders.
    ...dueItems(schedule, today(), 14)
      .filter((d) => names.has(d.record.cattle_id))
      .map((d) => ({
        key: `h-${d.record.id}`,
        animal: d.record.cattle_id,
        title: `${d.record.product ?? d.record.description} (${o("health_type", d.record.record_type)})`,
        status: dueLabel(t, d.daysUntilDue),
        days: d.daysUntilDue,
        tone: d.overdue ? ("red" as const) : ("amber" as const),
      })),
    ...(breeding?.cows ?? []).flatMap((c) =>
      c.alerts.map((a) => ({
        key: `b-${c.id}-${a.kind}`,
        animal: c.id,
        title: t(a.kind === "service_overdue" ? "breeding.alert.service_overdue_long" : `breeding.alert.${a.kind}`),
        status: a.date ? dueLabel(t, a.daysUntil) : t("overview.review"),
        days: a.date ? a.daysUntil : 0,
        tone: a.kind === "service_overdue" || a.daysUntil < 0 ? ("red" as const) : ("blue" as const),
      })),
    ),
  ]
    .map((r) => ({ ...r, name: names.get(r.animal) ?? t("overview.animal") }))
    .sort((a, b) => a.days - b.days);
});
