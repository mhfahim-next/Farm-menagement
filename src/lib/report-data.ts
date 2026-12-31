import "server-only";
// Every report on the Reports page (and the day/month downloads), read from the farm's records.
import type { FarmContext } from "@/lib/auth";
import { cashSheet, cashStart } from "@/lib/cash";
import type { Cell } from "@/lib/csv";
import { milkByCow, moneyByDay, periodOf, salesByDay, salesTotals, type MilkRow } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import type { LedgerRow, LedgerSource } from "@/lib/finance";
import { isSummary, summaryReport, SUMMARY_KINDS, type DaySheet, type RowLook, type SummaryReport } from "@/lib/summary-reports";
import type { Payment, Sale } from "@/lib/trade";

export const KINDS = [...SUMMARY_KINDS, "cattle", "milk", "weights", "health", "breeding", "flocks", "sales", "stock", "finance", "sales-day", "sales-month", "finance-day", "finance-month", "cashbook-month"] as const;
export type Kind = (typeof KINDS)[number];
const PAGE = 1000; // the API returns at most 1000 rows per request

const r2 = (n: number) => Math.round(n * 100) / 100;

type Row = Record<string, unknown>;

/** Reads every row of a query by paging through it. */
async function fetchAll(page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) {
  const out: Row[] = [];
  for (let from = 0; from < 100_000; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

const totalsOf = (rows: Cell[][], columns: number[]) => new Map(columns.map((i) => [i, r2(rows.reduce((s, r) => s + Number(r[i] ?? 0), 0))]));

/** Columns that hold money, and columns with a total under them (0 = the first). */
const MONEY: Partial<Record<Kind, number[]>> = { cattle: [10], health: [7], breeding: [9], sales: [5, 6, 7, 8], stock: [5, 6], finance: [4] };
const SUMS: Partial<Record<Kind, number[]>> = { health: [7], breeding: [9], flocks: [2, 3, 4, 5, 6, 7], sales: [6, 7, 8] };

export type ReportTable = {
  header: string[];
  rows: Cell[][];
  money: number[];
  exact: number[];
  note: string | null;
  /** Total of each column that has one, by its place. */
  totals: Map<number, number>;
  /** Rows that look different (a heading, a total, another sort of number), by their place. */
  looks: Map<number, RowLook>;
  /** Figures shown above the table. */
  tiles: [string, string][] | null;
  bands: (string | null)[] | null;
  footer: SummaryReport["footer"] | null;
  day: DaySheet | null;
  /** The first column is a date shared by several lines. */
  byDate: boolean;
  /** Income and expense, for the income & expense report. */
  incomeExpense: { income: number; expense: number } | null;
  /** The days it covers; null for a list without dates. */
  from: string | null;
  to: string | null;
  fileName: string;
};

/** The rows of one report, in the reader's language: the CSV and the printed (PDF) report share them. */
export async function reportTable({ supabase, farm }: Pick<FarmContext, "supabase" | "farm">, kind: Kind, params: URLSearchParams): Promise<ReportTable> {
  const { t, o, e } = await getI18n();
  let incomeExpense: ReportTable["incomeExpense"] = null;
  const date = (v: string | null, fallback: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fallback);
  // The sales and income/expense pages download the day or month they show.
  const period = /-(day|month)$/.test(kind) ? periodOf({ day: params.get("day"), month: params.get("month") }, today()) : null;
  const from = period?.from ?? date(params.get("from"), today(-29));
  const to = period?.to ?? date(params.get("to"), today());

  const safeFarm = farm.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "farm";
  if (isSummary(kind)) {
    const s = await summaryReport({ supabase, farm }, kind, params, from <= to ? { from, to } : { from: to, to: from });
    return {
      header: s.header,
      rows: s.rows,
      money: s.money ?? [],
      exact: s.exact ?? [],
      note: s.note ?? null,
      totals: totalsOf(s.rows, s.sums ?? []),
      looks: s.looks ?? new Map(),
      tiles: s.tiles ?? [],
      bands: s.bands ?? null,
      footer: s.rows.length ? (s.footer ?? null) : null,
      day: s.day ?? null,
      byDate: s.byDate ?? false,
      incomeExpense: null,
      from: s.from ?? null,
      to: s.to ?? null,
      fileName: `farmflows-${safeFarm}-${kind}-${s.from && s.to ? (s.day ? s.from : `${s.from}-${s.to}`) : today()}`,
    };
  }

  const base = (table: string) => supabase.from(table).select("*").eq("farm_id", farm.id);
  const range = (col: string) => (q: ReturnType<typeof base>) => q.gte(col, from).lte(col, to).order(col).order(col === "txn_date" ? "source_id" : "id"); // the second order keeps pages from repeating or skipping rows

  // Animal and flock lookups for readable names.
  const { data: animals } = await supabase.from("cattle").select("id, tag_number, name").eq("farm_id", farm.id);
  const tagOf = new Map((animals ?? []).map((a) => [a.id, `${a.tag_number}${a.name ? ` · ${a.name}` : ""}`]));
  const col = (key: Parameters<typeof t>[0]) => t(key);

  let header: string[] = [];
  let rows: Cell[][] = [];
  let sums = SUMS[kind] ?? [];

  if (kind === "cattle") {
    const data = await fetchAll((a, b) => base("cattle").is("deleted_at", null).order("tag_number").order("id").range(a, b));
    header = (["tag", "name", "type", "sex", "breed", "status", "dob", "mother", "father", "purchaseDate", "purchasePrice", "notes"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((c) => [
      c.tag_number as string, c.name as string, o("cattle_category", c.category as string), e(c.sex as string),
      c.breed ? o("cattle_breed", c.breed as string) : "", o("cattle_status", c.status as string),
      c.date_of_birth as string, c.mother_id ? tagOf.get(c.mother_id as string) : "", c.father as string,
      c.purchase_date as string, c.purchase_price as number, c.notes as string,
    ]);
  } else if (kind === "milk") {
    const data = await fetchAll((a, b) => range("record_date")(base("milk_records")).range(a, b));
    const lines = milkByCow(data as unknown as MilkRow[]).sort((a, b) => a.day.localeCompare(b.day) || Number(a.cow === null) - Number(b.cow === null) || (tagOf.get(a.cow ?? "") ?? "").localeCompare(tagOf.get(b.cow ?? "") ?? "", undefined, { numeric: true }));
    const other = lines.some((l) => l.other !== null);
    const fat = params.get("fat") === "1"; // only when asked for
    const litres = col("reports.col.litres");
    header = [col("reports.col.date"), col("reports.col.animal"), o("milk_session", "morning"), o("milk_session", "evening"), ...(other ? [o("milk_session", "other")] : []), `${t("period.total")} (${litres})`, ...(fat ? [col("reports.col.fat")] : []), col("reports.col.notes")];
    rows = lines.map((l) => [l.day, l.cow === null ? t("milk.herdLine") : tagOf.get(l.cow), l.morning, l.evening, ...(other ? [l.other] : []), l.total, ...(fat ? [l.fat] : []), l.notes]);
    sums = other ? [2, 3, 4, 5] : [2, 3, 4];
  } else if (kind === "weights") {
    const data = await fetchAll((a, b) => range("weigh_date")(base("cattle_weights")).range(a, b));
    header = (["date", "animal", "weightKg", "method", "girth", "length", "notes"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((r) => [
      r.weigh_date as string, tagOf.get(r.cattle_id as string), r.weight_kg as number,
      t(`weight.methods.${r.method as "scale" | "tape" | "estimate"}`),
      r.heart_girth_cm as number, r.body_length_cm as number, r.notes as string,
    ]);
  } else if (kind === "health") {
    const data = await fetchAll((a, b) => range("record_date")(base("health_records")).range(a, b));
    header = (["date", "animal", "type", "product", "dose", "batch", "givenBy", "cost", "nextDue", "withdrawal", "notes"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((r) => [r.record_date as string, tagOf.get(r.cattle_id as string), o("health_type", r.record_type as string), (r.product ?? r.description) as string, r.dose as string, r.batch_number as string, r.vet_name as string, r.cost as number, r.next_due_date as string, r.withdrawal_until as string, r.description as string]);
  } else if (kind === "breeding") {
    const data = await fetchAll((a, b) => range("event_date")(base("breeding_events")).range(a, b));
    header = (["date", "time", "animal", "event", "bullSemen", "technician", "result", "expectedCalving", "signs", "cost", "notes"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((r) => [r.event_date as string, r.event_time ? String(r.event_time).slice(0, 5) : "", tagOf.get(r.cattle_id as string), o("breeding_event", r.event_type as string), r.bull_or_semen as string, r.technician as string, r.result ? o("pregnancy_result", r.result as string) : "", r.expected_calving_date as string, r.heat_signs ? String(r.heat_signs).split(",").map((s) => o("heat_sign", s.trim())).join("; ") : "", r.cost as number, r.notes as string]);
  } else if (kind === "flocks") {
    const { data: fl } = await supabase.from("flocks").select("id, name").eq("farm_id", farm.id);
    const flockName = new Map((fl ?? []).map((x) => [x.id, x.name]));
    const data = await fetchAll((a, b) => range("log_date")(base("flock_daily_logs")).range(a, b));
    header = (["date", "flock", "eggs", "broken", "deaths", "culled", "feedKg", "waterL", "notes"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((r) => [r.log_date as string, flockName.get(r.flock_id as string), r.eggs_collected as number, r.eggs_broken as number, r.mortality as number, r.culled as number, r.feed_kg as number, r.water_liters as number, r.notes as string]);
  } else if (kind === "sales") {
    const { data: bs } = await supabase.from("buyers").select("id, name").eq("farm_id", farm.id);
    const buyerName = new Map((bs ?? []).map((x) => [x.id, x.name]));
    const data = await fetchAll((a, b) => range("sale_date")(base("sales")).range(a, b));
    header = (["date", "buyer", "product", "quantity", "unit", "rate", "amount", "paid", "due", "fat", "snf", "notes"] as const).map((k) => (k === "product" ? t("sales.entry") : k === "due" ? t("sales.due") : col(`reports.col.${k}`))); // col.product means a medicine
    rows = data.map((r) => [
      r.sale_date as string,
      r.buyer_id ? buyerName.get(r.buyer_id as string) : t("sales.cash"),
      t(`sales.productName.${r.product as "milk"}`),
      r.quantity as number,
      t(`sales.unitName.${r.unit as "litre"}`),
      r.unit_price as number,
      r.amount as number,
      r.paid_amount as number,
      r2(Number(r.amount) - Number(r.paid_amount)),
      r.fat_percent as number,
      r.snf_percent as number,
      r.notes as string,
    ]);
  } else if (kind === "sales-day" || kind === "sales-month") {
    const { data: bs } = await supabase.from("buyers").select("id, name").eq("farm_id", farm.id);
    const buyerName = new Map((bs ?? []).map((x) => [x.id, x.name]));
    const sales = (await fetchAll((a, b) => range("sale_date")(base("sales")).range(a, b))) as unknown as Sale[];
    const payments = (await fetchAll((a, b) => range("pay_date")(base("buyer_payments")).range(a, b))) as unknown as Payment[];
    const total = salesTotals(sales, payments);
    if (kind === "sales-day") {
      header = [col("reports.col.date"), t("sales.buyer"), t("sales.entry"), col("reports.col.quantity"), col("reports.col.unit"), col("reports.col.rate"), t("sales.colAmount"), t("sales.colPaid"), t("sales.due"), col("reports.col.notes")];
      rows = [
        ...sales.map((s): Cell[] => [s.sale_date, s.buyer_id ? buyerName.get(s.buyer_id) : t("sales.cash"), t(`sales.productName.${s.product}`), s.quantity, t(`sales.unitName.${s.unit}`), s.unit_price, s.amount, s.paid_amount, Math.round((Number(s.amount) - Number(s.paid_amount)) * 100) / 100, s.notes]),
        ...payments.map((p): Cell[] => [p.pay_date, buyerName.get(p.buyer_id), `${t("sales.oldDuePaid")} · ${t(`sales.methodName.${p.method}`)}`, "", "", "", "", p.amount, "", p.notes]),
        [t("period.total"), "", "", "", "", "", total.sold, total.received, total.owed, ""],
      ];
    } else {
      const line = (first: string, d: typeof total): Cell[] => [first, ...(farm.has_dairy ? [d.litres] : []), ...(farm.has_layer ? [d.eggs] : []), d.sold, d.received, d.owed];
      header = [col("reports.col.date"), ...(farm.has_dairy ? [`${t("sales.milkSold")} (${t("sales.unitName.litre")})`] : []), ...(farm.has_layer ? [t("sales.eggsSold")] : []), t("sales.soldDay"), t("sales.received"), t("sales.newDue")];
      rows = [...salesByDay(sales, payments).reverse().map((d) => line(d.day, d)), line(t("period.total"), total)];
    }
  } else if (kind === "finance-day" || kind === "finance-month") {
    const view = params.get("view");
    const data = (await fetchAll((a, b) => {
      const q = base("finance_ledger");
      return range("txn_date")(view ? q.eq("module", view) : q).range(a, b);
    })) as unknown as LedgerRow[];
    const days = moneyByDay(data).reverse();
    const income = Math.round(days.reduce((s, d) => s + d.income, 0) * 100) / 100;
    const expense = Math.round(days.reduce((s, d) => s + d.expense, 0) * 100) / 100;
    if (kind === "finance-day") {
      header = [col("reports.col.date"), col("reports.col.category"), col("reports.col.module"), col("reports.col.description"), t("finance.income"), t("finance.expenses")];
      rows = [
        ...data.map((x): Cell[] => [x.txn_date, o("finance_category", x.category), o("txn_module", x.module), x.description, x.txn_type === "income" ? x.amount : "", x.txn_type === "expense" ? x.amount : ""]),
        [t("period.total"), "", "", "", income, expense],
      ];
    } else {
      const line = (first: string, i: number, x: number): Cell[] => [first, i, x, Math.round((i - x) * 100) / 100];
      header = [col("reports.col.date"), t("finance.income"), t("finance.expenses"), t("finance.profit")];
      rows = [...days.map((d) => line(d.day, d.income, d.expense)), line(t("period.total"), income, expense)];
    }
  } else if (kind === "cashbook-month") {
    const now = today();
    const days = (await cashStart({ supabase, farm })) ? await cashSheet({ supabase, farm }, from, to < now ? to : now) : [];
    const cash = t("cash.accountName.cash");
    const bank = t("cash.accountName.bank");
    header = [col("reports.col.date"), `${cash}: ${t("cash.openingBalance")}`, t("cash.cashIn"), t("cash.cashOut"), `${cash}: ${t("cash.closingBalance")}`, t("cash.receivable"), t("cash.payable"), `${bank}: ${t("cash.openingBalance")}`, t("cash.bankIn"), t("cash.bankOut"), `${bank}: ${t("cash.closingBalance")}`];
    rows = days.map((d) => [d.day, d.cash_open, d.cash_in, d.cash_out, d.cash_close, d.receivable, d.payable, d.bank_open, d.bank_in, d.bank_out, d.bank_close]);
  } else if (kind === "stock") {
    const { data: items } = await supabase.from("inventory_items").select("id, name, unit").eq("farm_id", farm.id);
    const itemOf = new Map((items ?? []).map((x) => [x.id, x]));
    const data = await fetchAll((a, b) => range("move_date")(base("inventory_moves")).range(a, b));
    header = (["date", "item", "moveType", "quantity", "unit", "cost", "paid", "supplier", "notes"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((r) => {
      const item = itemOf.get(r.item_id as string);
      const signed = r.move_type === "use" || r.move_type === "return" ? -Number(r.quantity) : Number(r.quantity);
      return [
        r.move_date as string,
        item?.name,
        t(`stock.moveTab.${r.move_type as "purchase"}`),
        signed,
        item ? t(`stock.unit.${item.unit as "kg"}`) : "",
        r.total_cost as number,
        (r.paid_amount ?? r.total_cost) as number,
        r.supplier as string,
        r.notes as string,
      ];
    });
  } else {
    const data = await fetchAll((a, b) => range("txn_date")(base("finance_ledger")).range(a, b));
    incomeExpense = { income: 0, expense: 0 };
    for (const r of data) incomeExpense[r.txn_type as "income" | "expense"] += Number(r.amount);
    header = (["date", "type", "module", "category", "amount", "description", "source"] as const).map((k) => col(`reports.col.${k}`));
    rows = data.map((r) => [r.txn_date as string, o("txn_type", r.txn_type as string), o("txn_module", r.module as string), o("finance_category", r.category as string), r.amount as number, r.description as string, t(r.source === "inventory" && Number(r.amount) < 0 ? "finance.source.inventoryReturn" : `finance.source.${r.source as LedgerSource}`)]);
  }

  const dated = kind !== "cattle";
  return {
    header,
    rows,
    money: MONEY[kind] ?? [],
    exact: [],
    note: null,
    totals: totalsOf(rows, sums),
    looks: new Map(),
    tiles: null,
    bands: null,
    footer: null,
    day: null,
    byDate: dated,
    incomeExpense,
    from: dated ? from : null,
    to: dated ? to : null,
    fileName: `farmflows-${safeFarm}-${period ? `${kind.split("-")[0]}-${period.value}` : `${kind}-${dated ? `${from}-${to}` : today()}`}`,
  };
}
