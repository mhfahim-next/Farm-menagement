import type { Metadata } from "next";
import Link from "@/components/local-link";
import { PageHeader } from "@/components/ui";
import { MANAGERS, READERS, requireRole, STAFF, type FarmContext } from "@/lib/auth";
import { loadBreedingBoard } from "@/lib/breeding-data";
import { milkingCategories } from "@/lib/cattle";
import { periodOf } from "@/lib/daily";
import { entryChoices, expenseForm, type LedgerRow } from "@/lib/finance";
import { today } from "@/lib/format";
import { healthStock } from "@/lib/health-stock";
import type { I18n } from "@/lib/i18n/core";
import { getI18n } from "@/lib/i18n/server";
import { breedsAnimals, keepsAnimals, keepsPoultry, moduleAllowed } from "@/lib/modules";
import { loadStaffLedgers } from "@/lib/staff-ledger-data";
import { unpaidPurchases, type StockItem } from "@/lib/trade";
import { ExpenseBook, type ExpenseBookData } from "./expense-book";
import { ExpenseList, type ExpenseDue } from "./expense-list";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.expenses") };
}

/** Workers and what each is owed; only for managers. */
async function loadWorkers({ supabase, farm }: Pick<FarmContext, "supabase" | "farm">) {
  const { data } = await supabase.from("staff").select("*").eq("farm_id", farm.id).eq("active", true).order("name");
  const staff = data ?? [];
  const ledgers = await loadStaffLedgers(supabase, farm.id, staff, today());
  return staff.map((s) => ({ id: s.id as string, name: s.name as string, balance: ledgers.get(s.id)?.balance ?? 0 }));
}

/** What the feed, medicine, breeding and wages forms offer, all at once so that picking one is instant. */
async function loadBook({ supabase, farm, role }: FarmContext, i18n: I18n, modules: ExpenseBookData["modules"]): Promise<ExpenseBookData> {
  const { o, rows } = i18n;
  const animalFarm = keepsAnimals(farm);
  const [stock, suppliers, animals, flocks, medicines, breeding, workers] = await Promise.all([
    supabase.from("inventory_stock").select("*").eq("farm_id", farm.id).eq("archived", false).order("name"),
    supabase.from("supplier_balances").select("id, name, due").eq("farm_id", farm.id).eq("archived", false).order("name"),
    animalFarm
      ? supabase.from("cattle").select("id, tag_number, name, category").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null).order("tag_number")
      : null,
    keepsPoultry(farm) ? supabase.from("flocks").select("id, name").eq("farm_id", farm.id).eq("status", "active").is("deleted_at", null).order("name") : null,
    animalFarm ? healthStock(supabase, farm.id, role) : undefined,
    breedsAnimals(farm) ? loadBreedingBoard({ supabase, farm }) : null,
    MANAGERS.includes(role) ? loadWorkers({ supabase, farm }) : undefined,
  ]);
  const milking = milkingCategories(rows);
  const label = (c: { tag_number: string; name: string | null }) => `${c.tag_number}${c.name ? ` · ${c.name}` : ""}`;
  return {
    farmId: farm.id,
    currency: farm.currency,
    today: today(),
    modules,
    items: ((stock.data ?? []) as StockItem[]).map((i) => ({ id: i.id, name: i.name, unit: i.unit, kind: i.kind, on_hand: Number(i.on_hand) })),
    suppliers: ((suppliers.data ?? []) as { id: string; name: string; due: number }[]).map((x) => ({ id: x.id, name: x.name, due: Number(x.due) })),
    animals: animals ? (animals.data ?? []).map((c) => ({ id: c.id, label: label(c), milking: milking.includes(c.category) })) : undefined,
    flocks: flocks ? (flocks.data ?? []).map((x) => ({ id: x.id, label: x.name })) : undefined,
    healthStock: medicines,
    breeding: breeding
      ? {
          cows: breeding.cows.map((c) => ({ id: c.id, species: c.species, label: `${label(c)} — ${o("cattle_category", c.category)}` })),
          checkDays: breeding.checkDays,
          gestationDays: breeding.rules.gestationDays,
        }
      : undefined,
    workers,
  };
}

/** What is still owed for the purchases from `from` to `to`: later payments clear the oldest ones first. */
async function loadDues({ supabase, farm }: Pick<FarmContext, "supabase" | "farm">, from: string, to: string): Promise<Map<string, ExpenseDue>> {
  const { data } = await supabase
    .from("inventory_moves")
    .select("id, supplier, supplier_id")
    .eq("farm_id", farm.id)
    .in("move_type", ["purchase", "return"])
    .gte("move_date", from)
    .lte("move_date", to);
  const bought = (data ?? []) as { id: string; supplier: string | null; supplier_id: string | null }[];
  const dues = new Map<string, ExpenseDue>(bought.map((m) => [m.id, { supplier: m.supplier, left: 0 }]));
  const ids = [...new Set(bought.flatMap((m) => m.supplier_id ?? []))];
  if (ids.length === 0) return dues;
  type Row = { id: string; supplier_id: string; move_date: string; total_cost: number | null; paid_amount: number | null; created_at: string };
  const [{ data: owing }, { data: moves }] = await Promise.all([
    supabase.from("supplier_balances").select("id, due").eq("farm_id", farm.id).gt("due", 0).in("id", ids),
    supabase.from("inventory_moves").select("id, supplier_id, move_date, total_cost, paid_amount, created_at").eq("farm_id", farm.id).eq("move_type", "purchase").in("supplier_id", ids),
  ]);
  for (const s of (owing ?? []) as { id: string; due: number }[]) {
    for (const u of unpaidPurchases(Number(s.due), ((moves ?? []) as Row[]).filter((m) => m.supplier_id === s.id))) {
      const row = dues.get(u.move.id);
      if (row) row.left = u.left;
    }
  }
  return dues;
}

/** The expenses from `from` to `to`, newest first, with what is still owed for them and the names of the animals they were for. */
async function loadExpenses(ctx: Pick<FarmContext, "supabase" | "farm">, from: string, to: string) {
  const { supabase, farm } = ctx;
  const [{ data, error }, dues] = await Promise.all([
    supabase
      .from("finance_ledger")
      .select("*")
      .eq("farm_id", farm.id)
      .eq("txn_type", "expense")
      .gte("txn_date", from)
      .lte("txn_date", to)
      .order("txn_date", { ascending: false })
      .order("source_id"),
    loadDues(ctx, from, to),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as LedgerRow[];
  const ids = [...new Set(rows.filter((x) => x.source === "health" || x.source === "breeding").flatMap((x) => x.ref_id ?? []))];
  const { data: cattle } = ids.length ? await supabase.from("cattle").select("id, tag_number").eq("farm_id", farm.id).in("id", ids) : { data: [] };
  return { rows, dues, animals: new Map((cattle ?? []).map((c) => [c.id as string, c.tag_number as string])) };
}

/** Every expense in one place: write any kind, then one day or the last 30 days to check, correct or delete. */
export default async function ExpensesPage({ searchParams }: PageProps<"/dashboard/expenses">) {
  const ctx = await requireRole(READERS);
  const { farm, role } = ctx;
  const i18n = await getI18n();
  const { t, options } = i18n;
  const manager = MANAGERS.includes(role);
  // People who may only look get the list alone.
  const writer = STAFF.includes(role);
  const modules = options("txn_module").filter((m) => moduleAllowed(farm, m.value)).map(({ value, label }) => ({ value, label }));
  const asked = (await searchParams).day;
  const day = typeof asked === "string" ? periodOf({ day: asked }, today()).value : null;
  const [book, listed] = await Promise.all([writer ? loadBook(ctx, i18n, modules) : null, loadExpenses(ctx, day ?? today(-29), day ?? today())]);

  return (
    <>
      <PageHeader title={t("nav.expenses")} description={t("money.expensesDesc")} />
      <div className="grid gap-6">
        {book && (
          <ExpenseBook
            choices={entryChoices(options("finance_category"), "expense", farm).direct.map((c) => ({ ...c, form: expenseForm(c.value, manager) }))}
            data={book}
            farmName={farm.name}
          />
        )}
        <ExpenseList rows={listed.rows} day={day} dues={listed.dues} animals={listed.animals} currency={farm.currency} writer={writer} manager={manager} i18n={i18n} />
      </div>
      {writer && (
        <p className="mt-4 text-sm">
          <Link href="/dashboard/finance/new?type=income" className="font-medium text-emerald-700 hover:underline">{t("money.ratherIncome")}</Link>
        </p>
      )}
    </>
  );
}
