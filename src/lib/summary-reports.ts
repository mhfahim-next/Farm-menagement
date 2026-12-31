import "server-only";
// The reports that add things up (month at a glance, dues, cows, wages, costs, stock, what's coming).
// The plain lists of records are in report-data.ts.
import { MANAGERS, type FarmContext } from "@/lib/auth";
import { monthBounds } from "@/lib/bill";
import { addDays, daysBetween, reproStatus, type BreedingEventLite } from "@/lib/breeding";
import { getAllBreedingRules } from "@/lib/breeding-data";
import { cashSheet, cashStart } from "@/lib/cash";
import type { Cell } from "@/lib/csv";
import { periodOf, salesTotals } from "@/lib/daily";
import { flockDueItems } from "@/lib/flock-health";
import { today } from "@/lib/format";
import { dueItems, dueLabel } from "@/lib/health";
import { getI18n } from "@/lib/i18n/server";
import { milkLitres, milkStockBetween, milkStockOn } from "@/lib/milk-stock";
import { loadMilkStock } from "@/lib/milk-stock-data";
import { breedsAnimals, farmModules, keepsAnimals, keepsPoultry } from "@/lib/modules";
import { monthResults, type MonthSummary } from "@/lib/profit";
import { countBirths, soldAnimals, feedLines, milkBook, milkYear, milkSaleAverage, milkByDay, milkDayStats, addSummaries, ageDue, costsByMonth, duesAt, herdAt, milkPerCow, monthPair, rangeBefore, type Range } from "@/lib/report-sums";
import { priceOn } from "@/lib/feed-day";
import { loadPrices, withUsedDays } from "@/lib/stock-use-data";
import { loadStaffLedgers } from "@/lib/staff-ledger-data";
import { daysLeft, isLow, lotsLeft, purchaseOwed, type Payment, type Sale, type StockItem, type StockMove } from "@/lib/trade";
import type { FlockHealthRecord, HealthRecord } from "@/lib/types";

export const SUMMARY_KINDS = ["monthly", "daysheet", "milkbook", "milkyear", "milkdaily", "dues", "cows", "payroll", "milkstock", "costs", "stocknow", "upcoming", "animaltrade", "feeduse", "feedmonth"] as const;
export type SummaryKind = (typeof SUMMARY_KINDS)[number];
export const isSummary = (kind: string): kind is SummaryKind => (SUMMARY_KINDS as readonly string[]).includes(kind);
/** Wages are for the owner and managers only, like the staff pages. */
export const mayRead = (kind: string, role: FarmContext["role"]) => kind !== "payroll" || MANAGERS.includes(role);

/** How one row looks: a heading, a total, or numbers of another sort than its columns. */
export type RowLook = { as?: "head" | "total"; fmt?: "money" | "exact" | "number" };

export type SummaryReport = {
  header: string[];
  rows: Cell[][];
  looks?: Map<number, RowLook>;
  money?: number[];
  /** Money columns that need the small coins too, like a price for one kilogram. */
  exact?: number[];
  sums?: number[];
  tiles?: [string, string][];
  /** A heading over neighbouring columns, by column (e.g. "Milk sold" over morning, evening, total). */
  bands?: (string | null)[];
  /** Under the table: a heading and its figures (as shown, and as a plain value for Excel). */
  footer?: { title: string; items: [label: string, shown: string, value: Cell][] };
  /** One day on one page: coloured figures on top, a heading for the table, and the milk stock under it. */
  day?: DaySheet;
  /** A line under everything: how a figure was worked out. */
  note?: string;
  /** The first column is a date: paper shows it once for all of its lines. */
  byDate?: boolean;
  from?: string;
  to?: string;
};

type Figure = [label: string, shown: string, value: Cell];
export type DaySheet = {
  figures: { tone: "blue" | "green" | "amber" | "violet"; figure: Figure }[];
  heading: string;
  empty: string;
  stock: { title: string; cells: Figure[]; left: Figure } | null;
  /** Why there is no stock to show. */
  noStock?: string;
};

type Ctx = Pick<FarmContext, "supabase" | "farm">;
const r2 = (n: number) => Math.round(n * 100) / 100;
const UPCOMING_DAYS = 30;

/** The rows of a query; allRowsFetch reads past 1000, and an error is thrown rather than shown as "nothing". */
async function read<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

const inRange = (day: string, r: Range) => day >= r.from && day <= r.to;

async function summary({ supabase, farm }: Ctx, r: Range) {
  return read<MonthSummary>(supabase.rpc("farm_monthly_summary", { p_farm: farm.id, p_from: r.from, p_to: r.to }));
}

/** Months of the picker: "YYYY-MM", never one that hasn't begun. */
function monthOf(params: URLSearchParams) {
  const m = params.get("month") ?? "";
  const now = today().slice(0, 7);
  return monthBounds(m) && m <= now ? m : now;
}

/** The picked month, up to today when it is still running. */
function monthSoFar(params: URLSearchParams): Range {
  const { from, to } = monthBounds(monthOf(params))!;
  return { from, to: to < today() ? to : today() };
}

/** The day of the picker, never one to come. */
function dayOf(params: URLSearchParams) {
  const period = periodOf({ day: params.get("day") }, today());
  return period.value <= today() ? period.value : today();
}

/** Years of the picker: "YYYY", never one that hasn't begun. */
function yearOf(params: URLSearchParams) {
  const y = params.get("year") ?? "";
  const now = today().slice(0, 4);
  return /^20\d{2}$/.test(y) && y <= now ? y : now;
}

export async function summaryReport(ctx: Ctx, kind: SummaryKind, params: URLSearchParams, range: Range): Promise<SummaryReport> {
  switch (kind) {
    case "monthly":
      return monthly(ctx, monthOf(params));
    case "daysheet":
      return daySheet(ctx, dayOf(params), params.get("session") === "1");
    case "milkbook":
      return milkBookReport(ctx, monthOf(params), params.get("split") === "1");
    case "milkyear":
      return milkYearReport(ctx, yearOf(params));
    case "milkdaily":
      return milkDaily(ctx, range);
    case "dues":
      return dues(ctx);
    case "cows":
      return cows(ctx, range);
    case "payroll":
      return payrollReport(ctx, monthOf(params));
    case "milkstock":
      return milkStock(ctx, range);
    case "costs":
      return costs(ctx, range);
    case "stocknow":
      return stockNow(ctx);
    case "upcoming":
      return upcoming(ctx);
    case "animaltrade":
      return animalTrade(ctx, monthSoFar(params));
    case "feeduse":
      return feedUse(ctx, range);
    case "feedmonth":
      return feedMonth(ctx, monthSoFar(params));
  }
}

/** One day's sales and milk stock. `session`: say morning or evening after each milk sale that has it. */
async function daySheet(ctx: Ctx, day: string, session: boolean): Promise<SummaryReport> {
  const { supabase, farm } = ctx;
  const { t, f, o } = await getI18n();
  const [milk, sales, payments, buyers, stock] = await Promise.all([
    milkRecords(ctx, { from: day, to: day }),
    // Every sale so far: what buyers owe that evening includes older ones.
    read<Sale>(supabase.from("sales").select("*").eq("farm_id", farm.id).lte("sale_date", day).order("created_at", { ascending: false }).order("id")),
    read<Payment>(supabase.from("buyer_payments").select("*").eq("farm_id", farm.id).lte("pay_date", day).order("created_at", { ascending: false }).order("id")),
    read<{ id: string; name: string }>(supabase.from("buyers").select("id, name").eq("farm_id", farm.id)),
    loadMilkStock(ctx),
  ]);
  const name = new Map(buyers.map((b) => [b.id, b.name]));
  const sold = sales.filter((s) => s.sale_date === day);
  const paid = payments.filter((p) => p.pay_date === day);
  const total = salesTotals(sold, []); // old dues paid that day are not that day's sales
  const owed = duesAt(
    [
      ...sales.filter((s) => s.buyer_id).map((s) => ({ who: s.buyer_id!, day: s.sale_date, due: Number(s.amount) - Number(s.paid_amount) })),
      ...payments.map((p) => ({ who: p.buyer_id, day: p.pay_date, due: -Number(p.amount) })),
    ],
    day,
  );
  const money = (label: string, n: number): Figure => [label, f.money(n, farm.currency), n];
  const litres = (label: string, n: number): Figure => [label, t("common.litersShort", { n: f.number(n, 2) }), n];
  const plain = (label: string, n: number, sign = ""): Figure => [label, `${sign}${f.number(Math.abs(n), 2)}`, n];
  const now = day === today();
  const rows: Cell[][] = [
    ...sold.map((s): Cell[] => {
      const due = r2(Number(s.amount) - Number(s.paid_amount));
      const what = `${t(`sales.productName.${s.product}`)} ${f.number(Number(s.quantity), 3)} ${t(`sales.unitName.${s.unit}`)}${s.unit_price != null ? ` × ${f.money(Number(s.unit_price), farm.currency)}` : ""}${session && s.session ? ` · ${o("milk_session", s.session)}` : ""}`;
      return [s.buyer_id ? name.get(s.buyer_id) : t("sales.cash"), what, Number(s.amount), Number(s.paid_amount) || null, due || null];
    }),
    ...paid.map((p): Cell[] => [name.get(p.buyer_id), `${t("sales.oldDuePaid")} · ${t(`sales.methodName.${p.method}`)}`, null, Number(p.amount), null]),
  ];
  const on = stock ? milkStockOn(stock.start, stock.litres, stock.days, day) : null;
  return {
    header: [t("sales.buyer"), t("sales.entry"), t("sales.colAmount"), t("sales.colPaid"), t("sales.due")],
    rows,
    money: [2, 3, 4],
    sums: [2, 3, 4],
    day: {
      figures: [
        { tone: "blue", figure: litres(t(now ? "reports.day.madeToday" : "reports.day.made"), r2(milk.reduce((n, m) => n + Number(m.quantity_liters), 0))) },
        { tone: "blue", figure: litres(t(now ? "reports.day.soldToday" : "reports.day.sold"), r2(sold.filter((s) => s.product === "milk").reduce((n, s) => n + milkLitres(Number(s.quantity), s.unit), 0))) },
        { tone: "blue", figure: money(t("reports.day.value"), total.sold) },
        { tone: "green", figure: money(t("reports.day.cash"), total.received) },
        { tone: "amber", figure: money(t(now ? "reports.day.dueToday" : "reports.day.due"), total.owed) },
        { tone: "violet", figure: money(t(now ? "reports.day.allDueToday" : "reports.day.allDue"), owed) },
      ],
      heading: t("sales.dayTitle"),
      empty: t("sales.noDay"),
      stock: on && {
        title: t("reports.day.stock"),
        cells: [
          plain(t("reports.day.opening"), on.opening),
          plain(t(now ? "reports.day.outputToday" : "mstock.made"), on.made, "+ "),
          plain(t("mstock.sold"), on.sold, "− "),
          plain(t("mstock.used"), on.used, "− "),
          ...(on.counted ? [plain(t("mstock.kind.count"), on.counted, on.counted > 0 ? "+ " : "− ")] : []),
          plain(t("reports.day.left"), on.closing),
        ],
        left: [t(now ? "reports.day.leftNow" : "reports.day.leftThen"), t("reports.day.litres", { n: f.number(on.closing, 2) }), on.closing],
      },
      noStock: stock ? t("reports.day.beforeStock", { date: f.date(stock.start) }) : t("reports.day.noStock"),
    },
    from: day,
    to: day,
  };
}

async function monthly(ctx: Ctx, month: string): Promise<SummaryReport> {
  const { supabase, farm } = ctx;
  const { t, f, o } = await getI18n();
  const pair = monthPair(month, today());
  const both = { from: pair.before.from, to: pair.now.to };
  const hasOther = Boolean(farm.has_fattening || farm.has_goat || farm.has_broiler);
  const animals = keepsAnimals(farm);
  const poultry = keepsPoultry(farm);

  const [sums, ledger, sales, payments, moves, supplierPays, suppliers, herd, calvings, logs, started] = await Promise.all([
    Promise.all([summary(ctx, pair.now), summary(ctx, pair.before)]),
    read<{ txn_date: string; txn_type: "income" | "expense"; amount: number; category: string }>(supabase.from("finance_ledger").select("txn_date, txn_type, amount, category, source, source_id").eq("farm_id", farm.id).gte("txn_date", both.from).lte("txn_date", both.to)),
    read<Sale>(supabase.from("sales").select("id, buyer_id, sale_date, product, module, unit, quantity, amount, paid_amount, cattle_id, flock_id").eq("farm_id", farm.id).lte("sale_date", both.to)),
    read<Payment>(supabase.from("buyer_payments").select("id, buyer_id, pay_date, amount").eq("farm_id", farm.id).lte("pay_date", both.to)),
    read<StockMove & { supplier_id: string }>(supabase.from("inventory_moves").select("id, supplier_id, move_date, move_type, total_cost, paid_amount").eq("farm_id", farm.id).not("supplier_id", "is", null).lte("move_date", both.to)),
    read<{ supplier_id: string; pay_date: string; amount: number }>(supabase.from("supplier_payments").select("id, supplier_id, pay_date, amount").eq("farm_id", farm.id).lte("pay_date", both.to)),
    read<{ id: string; opening_due: number }>(supabase.from("suppliers").select("id, opening_due").eq("farm_id", farm.id)),
    animals ? read<Parameters<typeof herdAt>[0][number] & { id: string; mother_id: string | null }>(supabase.from("cattle").select("id, status, left_on, purchase_date, date_of_birth, created_at, mother_id").eq("farm_id", farm.id).is("deleted_at", null)) : [],
    breedsAnimals(farm) ? read<{ cattle_id: string; event_date: string }>(supabase.from("breeding_events").select("id, cattle_id, event_date").eq("farm_id", farm.id).eq("event_type", "calving").gte("event_date", both.from).lte("event_date", both.to)) : [],
    poultry ? read<{ log_date: string; mortality: number | null }>(supabase.from("flock_daily_logs").select("id, log_date, mortality").eq("farm_id", farm.id).gte("log_date", both.from).lte("log_date", both.to)) : [],
    cashStart(ctx),
  ]);
  const sheets = started
    ? await Promise.all([pair.now, pair.before].map((r) => (r.to < started.start_date ? [] : cashSheet(ctx, r.to, r.to))))
    : [[], []];

  const buyerDues = [
    ...sales.filter((s) => s.buyer_id).map((s) => ({ who: s.buyer_id!, day: s.sale_date, due: Number(s.amount) - Number(s.paid_amount) })),
    ...payments.map((p) => ({ who: p.buyer_id, day: p.pay_date, due: -Number(p.amount) })),
  ];
  const supplierDues = [
    ...suppliers.map((s) => ({ who: s.id, day: "", due: Number(s.opening_due ?? 0) })),
    ...moves.map((m) => ({ who: m.supplier_id, day: m.move_date, due: purchaseOwed(m) })),
    ...supplierPays.map((p) => ({ who: p.supplier_id, day: p.pay_date, due: -Number(p.amount) })),
  ];

  const animalSales = sales.filter((s) => s.product === "animal");
  const side = (r: Range, i: 0 | 1) => {
    const s = addSummaries(sums[i]);
    const res = s && monthResults(s, farm.has_dairy, farm.has_layer, hasOther);
    const sold = salesTotals(sales.filter((x) => inRange(x.sale_date, r)), payments.filter((x) => inRange(x.pay_date, r)));
    const money = (type: string, category?: string) => r2(ledger.filter((l) => l.txn_type === type && inRange(l.txn_date, r) && (!category || l.category === category)).reduce((n, l) => n + Number(l.amount), 0));
    const income = money("income");
    const expense = money("expense");
    const left = (status: string) => herd.filter((a) => a.status === status && a.left_on && inRange(a.left_on, r)).length;
    const sheet = sheets[i][0];
    return {
      milk: Number(s?.milk_litres ?? 0),
      milkSold: Number(s?.milk_sold_litres ?? 0),
      litreCost: res?.dairy.costPerUnit ?? null,
      litrePrice: res?.dairy.avgSalePrice ?? null,
      eggs: Number(s?.eggs_collected ?? 0),
      eggsSold: Number(s?.eggs_sold ?? 0),
      eggCost: res?.layer.costPerUnit ?? null,
      income,
      expense,
      feed: money("expense", "Feed"),
      medicine: money("expense", "Medicine & vet"),
      labour: money("expense", "Labour"),
      profit: r2(income - expense),
      sold: sold.sold,
      received: sold.received,
      newDue: sold.owed,
      receivable: duesAt(buyerDues, r.to),
      payable: duesAt(supplierDues, r.to),
      cash: sheet?.cash_close ?? null,
      bank: sheet?.bank_close ?? null,
      herd: herdAt(herd, r.to),
      births: countBirths(calvings.filter((c) => inRange(c.event_date, r)), herd.filter((a) => !a.purchase_date && a.date_of_birth && inRange(a.date_of_birth, r))).total,
      animalsSold: animals ? soldAnimals(herd, animalSales, r).reduce((n, x) => n + x.count, 0) : 0,
      animalsDead: left("dead"),
      birdsDead: logs.filter((l) => inRange(l.log_date, r)).reduce((n, l) => n + Number(l.mortality ?? 0), 0),
    };
  };
  const now = side(pair.now, 0);
  const before = side(pair.before, 1);

  const rows: Cell[][] = [];
  const looks = new Map<number, RowLook>();
  const head = (label: string) => {
    looks.set(rows.length, { as: "head" });
    rows.push([label, "", "", ""]);
  };
  const line = (label: string, key: keyof typeof now, fmt: RowLook["fmt"] = "money", as?: "total") => {
    const [a, b] = [now[key], before[key]];
    looks.set(rows.length, { fmt, as });
    rows.push([label, a === null ? null : r2(a), b === null ? null : r2(b), a === null || b === null ? null : r2(a - b)]);
  };
  if (farm.has_dairy) {
    head(t("reports.sum.milk"));
    line(t("reports.sum.milkMade"), "milk", "number");
    line(t("reports.sum.milkSold"), "milkSold", "number");
    line(t("reports.sum.litreCost"), "litreCost", "exact");
    line(t("reports.sum.litrePrice"), "litrePrice", "exact");
  }
  if (farm.has_layer) {
    head(t("reports.sum.eggs"));
    line(t("reports.sum.eggsMade"), "eggs", "number");
    line(t("reports.sum.eggsSold"), "eggsSold", "number");
    line(t("reports.sum.eggCost"), "eggCost", "exact");
  }
  head(t("reports.group.money"));
  line(t("finance.income"), "income");
  line(t("finance.expenses"), "expense");
  line(`– ${o("finance_category", "Feed")}`, "feed");
  line(`– ${o("finance_category", "Medicine & vet")}`, "medicine");
  line(`– ${o("finance_category", "Labour")}`, "labour");
  line(t("finance.profit"), "profit", "money", "total");
  head(t("reports.sum.sales"));
  line(t("reports.sum.sold"), "sold");
  line(t("sales.received"), "received");
  line(t("sales.newDue"), "newDue");
  head(t("reports.sum.balance"));
  line(t("cash.receivable"), "receivable");
  line(t("cash.payable"), "payable");
  if (started) {
    line(t("cash.accountName.cash"), "cash");
    line(t("cash.accountName.bank"), "bank");
  }
  if (animals) {
    head(t("reports.group.animals"));
    line(t("reports.sum.herd"), "herd", "number");
    if (breedsAnimals(farm)) line(t("reports.sum.births"), "births", "number");
    line(t("reports.sum.animalsSold"), "animalsSold", "number");
    line(t("reports.sum.animalsDead"), "animalsDead", "number");
  }
  if (poultry) {
    head(t("reports.sum.birds"));
    line(t("reports.sum.birdsDead"), "birdsDead", "number");
  }
  // A month still running is compared with the same days of the month before.
  const label = (r: Range) => (pair.partial ? t("reports.sum.upTo", { month: f.month(r.from), n: f.number(Number(r.to.slice(8))) }) : f.month(r.from));
  const cur = (n: number) => f.money(n, farm.currency);
  return {
    header: [t("reports.sum.item"), label(pair.now), label(pair.before), t("reports.sum.change")],
    rows,
    looks,
    tiles: [
      ...(farm.has_dairy ? [[t("reports.sum.milkMade"), f.number(now.milk, 1)] as [string, string]] : []),
      [t("finance.income"), cur(now.income)],
      [t("finance.expenses"), cur(now.expense)],
      [t("finance.profit"), cur(now.profit)],
    ],
    ...pair.now,
  };
}

type MilkRecord = { cattle_id: string | null; record_date: string; session: string; quantity_liters: number };
const milkRecords = ({ supabase, farm }: Ctx, r: Range) =>
  read<MilkRecord>(supabase.from("milk_records").select("id, cattle_id, record_date, session, quantity_liters").eq("farm_id", farm.id).gte("record_date", r.from).lte("record_date", r.to));

/** What the herd gave: the total, averages, best and lowest day. */
async function milkFigures(days: ReturnType<typeof milkByDay>) {
  const { t, f, o } = await getI18n();
  const litres = (n: number) => t("common.litersShort", { n: f.number(n, 2) });
  const sum = (k: "morning" | "evening" | "other" | "total") => r2(days.reduce((s, d) => s + (d[k] ?? 0), 0));
  const line = (label: string, n: number): [string, string, Cell] => [label, litres(n), n];
  const stats = milkDayStats(days, today());
  const total = sum("total");
  // The milkings first, then their total, as one adds them up.
  const milking = (s: "morning" | "evening" | "other") => line(t("reports.book.madeIn", { session: o("milk_session", s) }), sum(s));
  const items = [milking("morning"), milking("evening"), ...(sum("other") > 0 ? [milking("other")] : []), line(t("reports.book.made"), total)];
  if (stats) {
    items.push(line(t("reports.book.perDay"), stats.perDay));
    if (stats.perCow !== null) items.push(line(t("reports.book.perCow"), stats.perCow));
    items.push([t("reports.book.best"), `${f.date(stats.best.day)} (${litres(stats.best.total)})`, stats.best.total]);
    items.push([t("reports.book.lowest"), `${f.date(stats.lowest.day)} (${litres(stats.lowest.total)})`, stats.lowest.total]);
  }
  return { items, total };
}

async function milkDaily(ctx: Ctx, range: Range): Promise<SummaryReport> {
  const { t, o } = await getI18n();
  const days = milkByDay(await milkRecords(ctx, range));
  const { items } = await milkFigures(days);
  return {
    header: [t("reports.col.date"), o("milk_session", "morning"), o("milk_session", "evening"), o("milk_session", "other"), t("reports.sum.totalLitres"), t("reports.book.cows"), t("reports.book.cowAvg")],
    rows: days.map((d) => [d.day, d.morning, d.evening, d.other, d.total, d.cows || null, d.cows ? r2(d.total / d.cows) : null]),
    sums: [1, 2, 3, 4],
    footer: { title: t("reports.group.summary"), items },
    ...range,
  };
}

/** `split`: the morning and evening sales in columns of their own, not only the day's total. */
async function milkBookReport(ctx: Ctx, month: string, split: boolean): Promise<SummaryReport> {
  const { supabase, farm } = ctx;
  const { t, f, o } = await getI18n();
  const bounds = monthBounds(month)!;
  const range = { from: bounds.from, to: bounds.to < today() ? bounds.to : today() };
  const [milk, sales, payments] = await Promise.all([
    milkRecords(ctx, range),
    // Every sale so far: what buyers owe at the month's end includes older ones.
    read<Sale>(supabase.from("sales").select("*").eq("farm_id", farm.id).lte("sale_date", range.to)),
    read<Payment>(supabase.from("buyer_payments").select("id, buyer_id, pay_date, amount").eq("farm_id", farm.id).lte("pay_date", range.to)),
  ]);
  const days = milkBook(milk, sales.filter((s) => s.product === "milk" && inRange(s.sale_date, range)), payments.filter((p) => inRange(p.pay_date, range)));
  const made = await milkFigures(days.flatMap((d) => (d.made ? [d.made] : [])));
  const sum = (pick: (d: (typeof days)[number]) => number | null) => r2(days.reduce((s, d) => s + (pick(d) ?? 0), 0));
  const litres = (label: string, n: number): [string, string, Cell] => [label, t("common.litersShort", { n: f.number(n, 2) }), n];
  const money = (label: string, n: number): [string, string, Cell] => [label, f.money(n, farm.currency), n];
  const sold = sum((d) => d.litres.total);
  const value = sum((d) => d.value.total);
  const unsaid = sum((d) => d.litres.none);
  const average = sold > 0 ? milkSaleAverage(days, today()) : null;
  const owed = duesAt(
    [
      ...sales.filter((s) => s.buyer_id).map((s) => ({ who: s.buyer_id!, day: s.sale_date, due: Number(s.amount) - Number(s.paid_amount) })),
      ...payments.map((p) => ({ who: p.buyer_id, day: p.pay_date, due: -Number(p.amount) })),
    ],
    range.to,
  );
  const [am, pm, all] = [o("milk_session", "morning"), o("milk_session", "evening"), t("period.total")];
  const [bandMade, bandSold, bandValue, bandMoney] = [t("reports.book.bandMade"), t("reports.book.bandSold"), t("reports.book.bandValue"), t("reports.group.money")];
  type Column = { name: string; band: string | null; of: (d: (typeof days)[number]) => Cell };
  const col = (band: string | null, name: string, of: Column["of"]): Column => ({ name, band, of });
  const columns: Column[] = [
    col(null, t("reports.col.date"), (d) => d.day),
    col(bandMade, am, (d) => d.made?.morning),
    col(bandMade, pm, (d) => d.made?.evening),
    col(bandMade, o("milk_session", "other"), (d) => d.made?.other),
    col(bandMade, all, (d) => d.made?.total),
    ...(split ? [col(bandSold, am, (d) => d.litres.morning), col(bandSold, pm, (d) => d.litres.evening)] : []),
    col(bandSold, all, (d) => d.litres.total),
    ...(split ? [col(bandValue, am, (d) => d.value.morning), col(bandValue, pm, (d) => d.value.evening)] : []),
    col(bandValue, all, (d) => d.value.total),
    col(bandMoney, t("reports.book.received"), (d) => d.received),
    col(bandMoney, t("reports.book.due"), (d) => d.due),
    col(bandMoney, t("reports.book.collected"), (d) => d.collected || null),
  ];
  return {
    header: columns.map((c) => c.name),
    bands: columns.map((c) => c.band),
    rows: days.map((d) => columns.map((c) => c.of(d))),
    money: columns.flatMap((c, i) => (c.band === bandValue || c.band === bandMoney ? [i] : [])),
    sums: columns.flatMap((c, i) => (c.band ? [i] : [])),
    footer: {
      title: t("reports.book.summaryOf", { month: f.month(month) }),
      items: [
        ...made.items,
        litres(t("reports.book.sold"), sold),
        ...(split && unsaid > 0 ? [litres(t("reports.book.unsaid"), unsaid)] : []),
        ...(average ? [litres(t("reports.book.soldPerDay"), average.litres)] : []),
        litres(t("reports.book.unsold"), r2(made.total - sold)),
        ...(sold > 0 ? [[t("reports.sum.litrePrice"), f.moneyExact(value / sold, farm.currency), r2(value / sold)] as [string, string, Cell]] : []),
        money(t("reports.book.value"), value),
        ...(average ? [money(t("reports.book.valuePerDay"), average.value)] : []),
        money(t("reports.book.receivedLong"), sum((d) => d.received)),
        money(t("reports.book.dueLong"), sum((d) => d.due)),
        money(t("reports.book.collected"), sum((d) => d.collected)),
        money(t("reports.book.owedEnd"), owed),
      ],
    },
    ...range,
  };
}

/** Milk sold in a year: twelve months, their total, and the due that piles up. */
async function milkYearReport({ supabase, farm }: Ctx, year: string): Promise<SummaryReport> {
  const { t, locale } = await getI18n();
  const range = { from: `${year}-01-01`, to: `${year}-12-31` < today() ? `${year}-12-31` : today() };
  const [sales, payments] = await Promise.all([
    read<Sale>(supabase.from("sales").select("id, buyer_id, sale_date, unit, quantity, amount, paid_amount").eq("farm_id", farm.id).eq("product", "milk").lte("sale_date", range.to)),
    read<Payment>(supabase.from("buyer_payments").select("id, buyer_id, pay_date, amount").eq("farm_id", farm.id).lte("pay_date", range.to)),
  ]);
  const { opening, months, closing } = milkYear(sales, payments, year, today());
  const header = [t("reports.year.no"), t("reports.year.month"), t("reports.year.litres"), t("reports.book.bandValue"), t("reports.year.cash"), t("reports.year.due"), t("reports.year.collected"), t("reports.year.received"), t("reports.year.balance")];
  const base = { header, money: [3, 4, 5, 6, 7, 8], ...range };
  if (opening === 0 && months.every((m) => m.value === 0 && m.collected === 0)) return { ...base, rows: [] };

  const name = (i: number) => new Date(Date.UTC(2026, i, 1)).toLocaleDateString(locale === "bn" ? "bn-BD" : "en-GB", { month: "long", timeZone: "UTC" });
  const rows: Cell[][] = opening === 0 ? [] : [[null, t("reports.year.opening"), null, null, null, null, null, null, opening]];
  // All twelve months are listed; those still to come are empty.
  for (let i = 0; i < 12; i++) {
    const m = months[i];
    rows.push(m ? [i + 1, name(i), m.litres, m.value, m.cash, m.due, m.collected, m.received, m.balance] : [i + 1, name(i), null, null, null, null, null, null, null]);
  }
  const sum = (k: "litres" | "value" | "cash" | "due" | "collected" | "received") => r2(months.reduce((s, m) => s + m[k], 0));
  const looks = new Map<number, RowLook>([[rows.length, { as: "total" }]]);
  rows.push([null, t("reports.year.total"), sum("litres"), sum("value"), sum("cash"), sum("due"), sum("collected"), sum("received"), closing]);
  return { ...base, rows, looks };
}

async function dues({ supabase, farm }: Ctx): Promise<SummaryReport> {
  const { t, f } = await getI18n();
  type Party = { id: string; name: string; phone: string | null; due: number; last_payment: string | null };
  const [buyers, sales, suppliers, moves] = await Promise.all([
    read<Party>(supabase.from("buyer_balances").select("id, name, phone, due, last_payment").eq("farm_id", farm.id).gt("due", 0)),
    read<Sale>(supabase.from("sales").select("id, buyer_id, sale_date, amount, paid_amount").eq("farm_id", farm.id).not("buyer_id", "is", null)),
    read<Party>(supabase.from("supplier_balances").select("id, name, phone, due, last_payment").eq("farm_id", farm.id).gt("due", 0)),
    read<StockMove>(supabase.from("inventory_moves").select("id, supplier_id, move_date, move_type, total_cost, paid_amount").eq("farm_id", farm.id).eq("move_type", "purchase").not("supplier_id", "is", null)),
  ]);
  const rows: Cell[][] = [];
  const looks = new Map<number, RowLook>();
  const part = (title: string, parties: Party[], entries: (id: string) => { day: string; owed: number }[]) => {
    looks.set(rows.length, { as: "head" });
    rows.push([title, "", "", "", "", "", ""]);
    const lines = parties.map((p) => ({ p, a: ageDue(Number(p.due), entries(p.id), today()) })).sort((x, y) => y.a.total - x.a.total);
    for (const { p, a } of lines) rows.push([p.name, p.phone, a.d30, a.d60, a.older, a.total, p.last_payment]);
    const sum = (k: "d30" | "d60" | "older" | "total") => r2(lines.reduce((n, l) => n + l.a[k], 0));
    looks.set(rows.length, { as: "total" });
    rows.push([t("period.total"), "", sum("d30"), sum("d60"), sum("older"), sum("total"), ""]);
    return sum("total");
  };
  const owedToUs = part(t("cash.receivable"), buyers, (id) => sales.filter((s) => s.buyer_id === id).map((s) => ({ day: s.sale_date, owed: Number(s.amount) - Number(s.paid_amount) })));
  const weOwe = part(t("cash.payable"), suppliers, (id) => moves.filter((m) => m.supplier_id === id).map((m) => ({ day: m.move_date, owed: purchaseOwed(m) })));
  return {
    header: [t("reports.col.name"), t("reports.sum.phone"), t("reports.sum.d30"), t("reports.sum.d60"), t("reports.sum.older"), t("period.total"), t("reports.sum.lastPaid")],
    rows: buyers.length + suppliers.length ? rows : [],
    looks,
    money: [2, 3, 4, 5],
    tiles: [
      [t("cash.receivable"), f.money(owedToUs, farm.currency)],
      [t("cash.payable"), f.money(weOwe, farm.currency)],
    ],
  };
}

async function cows({ supabase, farm }: Ctx, range: Range): Promise<SummaryReport> {
  const { t, f } = await getI18n();
  const before = rangeBefore(range);
  const [animals, milk] = await Promise.all([
    read<{ id: string; tag_number: string; name: string | null }>(supabase.from("cattle").select("id, tag_number, name").eq("farm_id", farm.id)),
    read<{ cattle_id: string | null; record_date: string; quantity_liters: number }>(supabase.from("milk_records").select("id, cattle_id, record_date, quantity_liters").eq("farm_id", farm.id).gte("record_date", before.from).lte("record_date", range.to)),
  ]);
  const name = new Map(animals.map((a) => [a.id, `${a.tag_number}${a.name ? ` · ${a.name}` : ""}`]));
  const list = milkPerCow(milk, range);
  const litres = (n: number) => t("common.litersShort", { n: f.number(n, 1) });
  const change = (now: number, was: number | null) => (was ? `${now >= was ? "+" : "−"}${f.number(Math.abs(((now - was) / was) * 100), 0)}%` : null);
  return {
    header: [t("reports.sum.rank"), t("reports.col.animal"), t("reports.sum.milkDays"), t("reports.sum.totalLitres"), t("reports.sum.avgDay"), t("reports.sum.bestDay"), t("reports.sum.avgBefore"), t("reports.sum.change")],
    rows: list.map((c, i) => [i + 1, name.get(c.cow), c.days, c.total, c.avg, c.best, c.before, change(c.avg, c.before)]),
    sums: [3],
    tiles: list.length
      ? [
          [t("reports.sum.bestCow"), `${name.get(list[0].cow) ?? "—"} (${litres(list[0].avg)})`],
          [t("reports.sum.lowestCow"), `${name.get(list[list.length - 1].cow) ?? "—"} (${litres(list[list.length - 1].avg)})`],
        ]
      : [],
    ...range,
  };
}

async function payrollReport({ supabase, farm }: Ctx, month: string): Promise<SummaryReport> {
  const { t, f } = await getI18n();
  type Staff = Parameters<typeof loadStaffLedgers>[2][number] & { name: string };
  const now = today();
  const [staff, payments] = await Promise.all([
    read<Staff>(supabase.from("staff").select("*").eq("farm_id", farm.id).order("name")),
    read<{ staff_id: string; pay_month: string; amount: number }>(supabase.from("staff_payments").select("id, staff_id, pay_month, amount").eq("farm_id", farm.id).eq("pay_type", "advance").gte("pay_month", `${month}-01`)),
  ]);
  const ledgers = await loadStaffLedgers(supabase, farm.id, staff, now);
  const rows: Cell[][] = [];
  for (const s of staff) {
    const l = ledgers.get(s.id);
    if (!l) continue;
    const at = l.months.findIndex((m) => m.month === month);
    if (at < 0) {
      // Left before this month with money still open: it is still shown.
      const last = l.months[l.months.length - 1];
      if (last && last.month < month && last.closing !== 0) rows.push([s.name, 0, 0, 0, 0, last.closing, 0, 0, 0, last.closing]);
      continue;
    }
    const m = l.months[at];
    const opening = at > 0 ? l.months[at - 1].closing : l.opening;
    // The account's last month also carries money noted for later months.
    const last = at === l.months.length - 1;
    const advance = r2(payments.filter((p) => p.staff_id === s.id && (p.pay_month.slice(0, 7) === month || last)).reduce((n, p) => n + Number(p.amount), 0));
    rows.push([s.name, r2(m.earned + m.deduction), m.absent + m.halfDays / 2, m.deduction, m.earned, opening, r2(m.paid - advance), advance, m.bonus, m.closing]);
  }
  const closing = rows.map((r) => Number(r[9]));
  const bounds = monthBounds(month)!;
  return {
    header: [t("reports.col.name"), t("staff.colSalary"), t("reports.sum.absent"), t("reports.sum.cut"), t("reports.sum.earned"), t("reports.sum.opening"), t("reports.sum.salaryPaid"), t("reports.sum.advance"), t("reports.sum.bonus"), t("reports.sum.payDue")],
    rows,
    money: [1, 3, 4, 5, 6, 7, 8, 9],
    sums: [1, 3, 4, 5, 6, 7, 8, 9],
    tiles: [
      [t("reports.sum.stillOwed"), f.money(closing.reduce((n, c) => n + Math.max(0, c), 0), farm.currency)],
      [t("reports.sum.takenAhead"), f.money(closing.reduce((n, c) => n + Math.max(0, -c), 0), farm.currency)],
    ],
    from: bounds.from,
    to: bounds.to < now ? bounds.to : now,
  };
}

async function milkStock(ctx: Ctx, range: Range): Promise<SummaryReport> {
  const { t, f } = await getI18n();
  const stock = await loadMilkStock(ctx);
  const days = stock ? milkStockBetween(stock.start, stock.litres, stock.days, range, today()) : [];
  const litres = (n: number) => t("common.litersShort", { n: f.number(n, 1) });
  return {
    header: [t("reports.col.date"), t("mstock.before"), t("mstock.made"), t("mstock.sold"), t("mstock.used"), t("mstock.kind.count"), t("mstock.left")],
    rows: days.map((d) => [d.day, d.opening, d.made, d.sold, d.used, d.counted, d.closing]),
    sums: [2, 3, 4, 5],
    tiles: days.length ? [[t("mstock.before"), litres(days[0].opening)], [t("mstock.left"), litres(days[days.length - 1].closing)]] : [],
    byDate: true,
    ...range,
  };
}

async function costs(ctx: Ctx, range: Range): Promise<SummaryReport> {
  const { supabase, farm } = ctx;
  const { t, f, o } = await getI18n();
  const [ledger, sums] = await Promise.all([
    read<{ txn_date: string; category: string; amount: number }>(supabase.from("finance_ledger").select("txn_date, category, amount, source, source_id").eq("farm_id", farm.id).eq("txn_type", "expense").gte("txn_date", range.from).lte("txn_date", range.to)),
    farm.has_dairy ? summary(ctx, range) : [],
  ]);
  const { months, lines, total } = costsByMonth(ledger);
  // Up to twelve months fit side by side; a longer time shows its totals only.
  const shown = months.length > 1 && months.length <= 12 ? months : [];
  const rows: Cell[][] = lines.map((l) => [o("finance_category", l.category), ...(shown.length ? l.months : []), l.total, `${f.number(l.share, 1)}%`]);
  const looks = new Map<number, RowLook>();
  if (rows.length) {
    looks.set(rows.length, { as: "total" });
    rows.push([t("period.total"), ...shown.map((_, i) => r2(lines.reduce((n, l) => n + l.months[i], 0))), total, ""]);
  }
  const hasOther = Boolean(farm.has_fattening || farm.has_goat || farm.has_broiler);
  const all = addSummaries(sums);
  const perLitre = (s: MonthSummary | null | undefined) => (s ? monthResults(s, farm.has_dairy, farm.has_layer, hasOther).dairy.costPerUnit : null);
  const allCost = perLitre(all);
  if (rows.length && all && Number(all.milk_litres) > 0) {
    const of = shown.map((m) => sums.find((s) => s.month.startsWith(m)));
    looks.set(rows.length, { fmt: "number" });
    rows.push([t("reports.sum.milkMade"), ...of.map((s) => Number(s?.milk_litres ?? 0)), Number(all.milk_litres), ""]);
    looks.set(rows.length, { fmt: "exact", as: "total" });
    rows.push([t("reports.sum.litreCost"), ...of.map((s) => { const c = perLitre(s); return c === null ? null : r2(c); }), allCost === null ? null : r2(allCost), ""]);
  }
  return {
    header: [t("reports.col.category"), ...shown.map((m) => f.month(m)), t("period.total"), t("reports.sum.share")],
    rows,
    looks,
    money: [...shown.map((_, i) => i + 1), shown.length + 1],
    tiles: [
      [t("finance.expenses"), f.money(total, farm.currency)],
      ...(allCost !== null ? [[t("reports.sum.litreCost"), f.moneyExact(allCost, farm.currency)] as [string, string]] : []),
    ],
    ...range,
  };
}

async function stockNow({ supabase, farm }: Ctx): Promise<SummaryReport> {
  const { t, f } = await getI18n();
  const [listed, lots] = await Promise.all([
    read<StockItem>(supabase.from("inventory_stock").select("*").eq("farm_id", farm.id).eq("archived", false).order("name")),
    read<{ id: string; item_id: string; quantity: number; expiry_date: string }>(supabase.from("inventory_moves").select("id, item_id, quantity, expiry_date").eq("farm_id", farm.id).eq("move_type", "purchase").not("expiry_date", "is", null)),
  ]);
  const items = await withUsedDays({ supabase, farm }, listed);
  const now = today();
  const soon = addDays(now, 30);
  let low = 0;
  let expiring = 0;
  const rows = items.map((i): Cell[] => {
    const left = Number(i.on_hand);
    const expiry = lotsLeft(left, lots.filter((l) => l.item_id === i.id))[0]?.lot.expiry_date ?? null;
    const notes: string[] = [];
    if (isLow(i)) {
      low++;
      notes.push(t("stock.low"));
    }
    if (expiry && expiry <= soon) {
      expiring++;
      notes.push(t(expiry < now ? "reports.sum.expired" : "reports.sum.expiresSoon"));
    }
    const cost = i.avg_cost === null ? null : r2(Number(i.avg_cost));
    return [i.name, t(`stock.kind.${i.kind}`), left, t(`stock.unit.${i.unit}`), cost, cost === null ? null : r2(Math.max(0, left) * Number(i.avg_cost)), daysLeft(i), expiry, notes.join(", ")];
  });
  const value = rows.reduce((n, r) => n + Number(r[5] ?? 0), 0);
  return {
    header: [t("reports.col.item"), t("reports.col.type"), t("reports.sum.onHand"), t("reports.col.unit"), t("reports.sum.avgCost"), t("reports.sum.value"), t("reports.sum.daysLeft"), t("reports.sum.expiry"), t("reports.sum.state")],
    rows,
    // The average price stays a plain number: money is shown without paisa.
    money: [5],
    sums: [5],
    tiles: [
      [t("reports.sum.value"), f.money(value, farm.currency)],
      [t("stock.low"), f.number(low)],
      [t("reports.sum.expiresSoon"), f.number(expiring)],
    ],
  };
}

async function upcoming({ supabase, farm }: Ctx): Promise<SummaryReport> {
  const { t, o, f } = await getI18n();
  const now = today();
  const until = addDays(now, UPCOMING_DAYS);
  const animals = keepsAnimals(farm);
  const poultry = keepsPoultry(farm);
  type Animal = { id: string; tag_number: string; name: string | null; sex: string; species: string | null };
  const [herd, health, events, flocks, flockHealth, rulesFor] = await Promise.all([
    animals ? read<Animal>(supabase.from("cattle").select("id, tag_number, name, sex, species").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null)) : [],
    animals ? read<HealthRecord>(supabase.from("health_records").select("*").eq("farm_id", farm.id)) : [],
    breedsAnimals(farm) ? read<BreedingEventLite & { cattle_id: string }>(supabase.from("breeding_events").select("*").eq("farm_id", farm.id)) : [],
    poultry ? read<{ id: string; name: string }>(supabase.from("flocks").select("id, name").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null)) : [],
    poultry ? read<FlockHealthRecord>(supabase.from("flock_health_records").select("*").eq("farm_id", farm.id)) : [],
    getAllBreedingRules({ supabase }),
  ]);
  const work: { date: string; who: string; what: string; detail: string | null }[] = [];
  const byId = new Map(herd.map((a) => [a.id, `${a.tag_number}${a.name ? ` · ${a.name}` : ""}`]));
  for (const d of dueItems(health, now, UPCOMING_DAYS)) {
    const who = byId.get(d.record.cattle_id);
    if (who) work.push({ date: d.record.next_due_date!, who, what: o("health_type", d.record.record_type), detail: d.record.product ?? d.record.description });
  }
  const flockName = new Map(flocks.map((x) => [x.id, x.name]));
  for (const d of flockDueItems(flockHealth, now, UPCOMING_DAYS)) {
    const who = flockName.get(d.record.flock_id);
    if (who) work.push({ date: d.record.next_due_date!, who, what: o("health_type", d.record.record_type), detail: d.record.product });
  }
  const eventsOf = new Map<string, BreedingEventLite[]>();
  for (const e of events) eventsOf.set(e.cattle_id, [...(eventsOf.get(e.cattle_id) ?? []), e]);
  for (const a of herd) {
    if (a.sex !== "female" || !eventsOf.has(a.id)) continue;
    const s = reproStatus(eventsOf.get(a.id)!, now, rulesFor(a.species));
    const add = (date: string | null, what: string) => date && date <= until && work.push({ date, who: byId.get(a.id)!, what, detail: null });
    add(s.pregnancyCheckDue, t("breeding.alert.pregnancy_check"));
    add(s.dryOffDue, t("breeding.alert.dry_off"));
    add(s.expectedCalving, t("reports.sum.calving"));
  }
  work.sort((a, b) => a.date.localeCompare(b.date) || a.who.localeCompare(b.who, undefined, { numeric: true }));
  const late = work.filter((w) => w.date < now).length;
  return {
    header: [t("reports.col.date"), t(poultry ? (animals ? "reports.sum.animalFlock" : "reports.col.flock") : "reports.col.animal"), t("reports.sum.work"), t("reports.col.description"), t("reports.sum.when")],
    rows: work.map((w) => [w.date, w.who, w.what, w.detail, dueLabel(t, Math.round((Date.parse(w.date) - Date.parse(now)) / 86_400_000))]),
    tiles: [[t("reports.sum.late"), f.number(late)]],
    byDate: true,
  };
}

/** Animals bought and sold in a month. */
async function animalTrade({ supabase, farm }: Ctx, range: Range): Promise<SummaryReport> {
  const { t, f, o } = await getI18n();
  type Animal = { id: string; tag_number: string; name: string | null; category: string; status: string; left_on: string | null; purchase_date: string | null; purchase_price: number | null; deleted_at: string | null };
  const [animals, allSales, buyers] = await Promise.all([
    read<Animal>(supabase.from("cattle").select("id, tag_number, name, category, status, left_on, purchase_date, purchase_price, deleted_at").eq("farm_id", farm.id)),
    read<Sale>(supabase.from("sales").select("*").eq("farm_id", farm.id).eq("product", "animal").order("sale_date").order("id")),
    read<{ id: string; name: string }>(supabase.from("buyers").select("id, name").eq("farm_id", farm.id)),
  ]);
  const buyer = new Map(buyers.map((b) => [b.id, b.name]));
  const label = (a: Animal) => `${a.tag_number}${a.name ? ` · ${a.name}` : ""}`;
  const bought = animals
    .filter((a) => !a.deleted_at && a.purchase_date && inRange(a.purchase_date, range))
    .sort((a, b) => a.purchase_date!.localeCompare(b.purchase_date!) || a.tag_number.localeCompare(b.tag_number, undefined, { numeric: true }));
  const sold = soldAnimals(animals, allSales, range)
    .filter((x) => x.sale || !x.animal?.deleted_at)
    .map(({ day, animal: a, sale, count }) => {
      const [price, paid] = [Number(sale?.amount ?? 0), Number(sale?.paid_amount ?? 0)];
      const who = !sale ? t("reports.trade.noSale") : sale.buyer_id ? (buyer.get(sale.buyer_id) ?? null) : t("sales.cash");
      const row: Cell[] = [day, a ? label(a) : t("reports.trade.unnamed", { n: f.number(count) }), a ? o("cattle_category", a.category) : null, who, sale ? price : null, sale ? paid : null, r2(price - paid) || null];
      return { count, price, paid, row };
    });

  const spent = r2(bought.reduce((n, a) => n + Number(a.purchase_price ?? 0), 0));
  const earned = r2(sold.reduce((n, s) => n + s.price, 0));
  const got = r2(sold.reduce((n, s) => n + s.paid, 0));
  const count = sold.reduce((n, s) => n + s.count, 0);
  const rows: Cell[][] = [];
  const looks = new Map<number, RowLook>();
  const line = (row: Cell[], look?: RowLook) => {
    if (look) looks.set(rows.length, look);
    rows.push(row);
  };
  if (bought.length || sold.length) {
    line([`${t("reports.trade.bought")} (${f.number(bought.length)})`, "", "", "", "", "", ""], { as: "head" });
    for (const a of bought) line([a.purchase_date, label(a), o("cattle_category", a.category), null, a.purchase_price === null ? null : Number(a.purchase_price), null, null]);
    line([t("reports.trade.totalBought"), "", "", "", spent, null, null], { as: "total" });
    line([`${t("reports.trade.sold")} (${f.number(count)})`, "", "", "", "", "", ""], { as: "head" });
    for (const s of sold) line(s.row);
    line([t("reports.trade.totalSold"), "", "", "", earned, got, r2(earned - got) || null], { as: "total" });
  }
  const cur = (n: number) => (n < 0 ? `−${f.money(-n, farm.currency)}` : f.money(n, farm.currency));
  return {
    header: [t("reports.col.date"), t("reports.col.animal"), t("reports.col.type"), t("sales.buyer"), t("reports.trade.price"), t("reports.trade.got"), t("sales.due")],
    rows,
    looks,
    money: [4, 5, 6],
    tiles: [
      [t("reports.trade.bought"), t("reports.trade.count", { n: f.number(bought.length) })],
      [t("reports.trade.totalBought"), cur(spent)],
      [t("reports.trade.sold"), t("reports.trade.count", { n: f.number(count) })],
      [t("reports.trade.totalSold"), cur(earned)],
      [t("reports.trade.difference"), cur(r2(earned - spent))],
    ],
    ...range,
  };
}

type FeedMoveRow = Pick<StockMove, "id" | "item_id" | "move_date" | "move_type" | "quantity" | "module" | "flock_id">;
const isFeed = (i: StockItem) => i.kind === "feed" || i.kind === "supplement";

/** The feeds of the farm (archived ones too) and what happened to them up to a day. */
async function feedMoves({ supabase, farm }: Ctx, to: string, from?: string) {
  const moves = supabase.from("inventory_moves").select("id, item_id, move_date, move_type, quantity, module, flock_id").eq("farm_id", farm.id).lte("move_date", to);
  const [items, rows, prices] = await Promise.all([
    read<StockItem>(supabase.from("inventory_stock").select("*").eq("farm_id", farm.id).order("name")),
    read<FeedMoveRow>((from ? moves.gte("move_date", from).eq("move_type", "use") : moves).order("move_date").order("id")),
    loadPrices({ supabase, farm }),
  ]);
  const feeds = new Map(items.filter(isFeed).map((i) => [i.id, i]));
  /** What some of a feed was worth on a day: at the last price paid by then. */
  const worth = (item: string, day: string, quantity: number) => {
    const price = priceOn(prices.get(item), day);
    return price === null ? null : quantity * price;
  };
  return { feeds, rows: rows.filter((m) => feeds.has(m.item_id)), worth };
}

/** The feed register: every day, which feed, for whom, how much, and what it was worth. */
async function feedUse(ctx: Ctx, range: Range): Promise<SummaryReport> {
  const { t, f, o } = await getI18n();
  const [{ feeds, rows: moves, worth: worthOn }, flocks] = await Promise.all([
    feedMoves(ctx, range.to, range.from),
    keepsPoultry(ctx.farm) ? read<{ id: string; name: string }>(ctx.supabase.from("flocks").select("id, name").eq("farm_id", ctx.farm.id)) : [],
  ]);
  const flock = new Map(flocks.map((x) => [x.id, x.name]));
  // Morning and evening feeding of the same thing is one line a day.
  const lines = new Map<string, { day: string; item: StockItem; who: string; quantity: number }>();
  for (const m of moves) {
    const item = feeds.get(m.item_id)!;
    const who = (m.flock_id && flock.get(m.flock_id)) || o("txn_module", m.module ?? item.module);
    const key = `${m.move_date}|${m.item_id}|${who}`;
    const line = lines.get(key) ?? { day: m.move_date, item, who, quantity: 0 };
    line.quantity += Number(m.quantity);
    lines.set(key, line);
  }
  const list = [...lines.values()].sort((a, b) => a.day.localeCompare(b.day) || a.item.name.localeCompare(b.item.name) || a.who.localeCompare(b.who));
  const worth = (l: { day: string; item: StockItem; quantity: number }) => {
    const n = worthOn(l.item.id, l.day, l.quantity);
    return n === null ? null : r2(n);
  };
  const total = r2(list.reduce((n, l) => n + (worth(l) ?? 0), 0));
  // Every day of the range counts, like in the monthly report: what is taken out in one go feeds many days.
  const days = daysBetween(range.from, range.to < today() ? range.to : today()) + 1;
  const byItem = new Map<string, { item: StockItem; quantity: number }>();
  for (const l of list) byItem.set(l.item.id, { item: l.item, quantity: (byItem.get(l.item.id)?.quantity ?? 0) + l.quantity });
  const money = (n: number) => f.money(n, ctx.farm.currency);
  return {
    header: [t("reports.col.date"), t("reports.feed.feed"), t("reports.feed.who"), t("reports.col.quantity"), t("reports.col.unit"), t("reports.feed.rate"), t("reports.feed.worth")],
    rows: list.map((l) => [l.day, l.item.name, l.who, Math.round(l.quantity * 1000) / 1000, t(`stock.unit.${l.item.unit}`), worthOn(l.item.id, l.day, 1), worth(l)]),
    money: [6],
    exact: [5],
    sums: [6],
    note: t("reports.feed.rateNote"),
    byDate: true,
    footer: {
      title: t("reports.feed.inAll"),
      items: [
        ...[...byItem.values()].map(({ item, quantity }): [string, string, Cell] => [item.name, `${f.number(quantity, 2)} ${t(`stock.unit.${item.unit}`)}`, Math.round(quantity * 1000) / 1000]),
        [t("reports.feed.worthAll"), money(total), total],
        [t("reports.feed.worthDay"), money(total / days), r2(total / days)],
      ],
    },
    ...range,
  };
}

/** A month's feed, item by item: at the start, bought, used, left, and what the used part was worth. */
async function feedMonth(ctx: Ctx, range: Range): Promise<SummaryReport> {
  const { t, f } = await getI18n();
  const [{ feeds, rows: moves, worth: worthOn }, milk] = await Promise.all([feedMoves(ctx, range.to), ctx.farm.has_dairy ? milkRecords(ctx, range) : []]);
  const days = Number(range.to.slice(8));
  const lines = feedLines(moves, range)
    .map((l) => ({ ...l, feed: feeds.get(l.item)! }))
    .sort((a, b) => a.feed.name.localeCompare(b.feed.name));
  const uses = moves.filter((m) => m.move_type === "use" && m.move_date >= range.from);
  const spent = (list: FeedMoveRow[]) => r2(list.reduce((n, m) => n + (worthOn(m.item_id, m.move_date, Number(m.quantity)) ?? 0), 0));
  /** Empty when no price was ever written down for it. */
  const worth = (item: string) => (worthOn(item, range.to, 1) === null ? null : spent(uses.filter((m) => m.item_id === item)));
  /** What one kilogram (or piece) of what was used cost on average: used times this is its worth. */
  const rate = (item: string, used: number) => {
    const n = worth(item);
    return n === null || used <= 0 ? null : r2(n / used);
  };
  const total = spent(uses);
  const onlyDairy = ctx.farm.has_dairy && farmModules(ctx.farm).length === 2; // dairy and "general"
  const cows = spent(uses.filter((m) => (m.module ?? feeds.get(m.item_id)!.module) === "dairy" || onlyDairy));
  const litres = milk.reduce((n, m) => n + Number(m.quantity_liters), 0);
  const money = (n: number) => f.money(n, ctx.farm.currency);
  return {
    header: [t("reports.feed.feed"), t("reports.col.unit"), t("reports.feed.opening"), t("reports.feed.bought"), t("reports.feed.used"), t("reports.feed.other"), t("reports.feed.closing"), t("reports.feed.perDay"), t("reports.feed.avgRate"), t("reports.feed.worth")],
    rows: lines.map((l) => [l.feed.name, t(`stock.unit.${l.feed.unit}`), l.opening, l.bought, l.used, l.other || null, l.closing, r2(l.used / days), rate(l.item, l.used), worth(l.item)]),
    money: [9],
    exact: [8],
    sums: [9],
    note: t("reports.feed.avgRateNote"),
    tiles: [
      [t("reports.feed.worthAll"), money(total)],
      [t("reports.feed.worthDay"), money(total / days)],
      ...(cows > 0 && litres > 0 ? [[t("reports.feed.perLitre"), f.moneyExact(cows / litres, ctx.farm.currency)] as [string, string]] : []),
    ],
    ...range,
  };
}
