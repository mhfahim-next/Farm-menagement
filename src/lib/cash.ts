import "server-only";
import type { FarmContext } from "@/lib/auth";

// Money in hand (supabase/migrations/20261230000000_cash_balance.sql and 20270101000000_cash_and_bank.sql).

export const ACCOUNTS = ["cash", "bank"] as const;
export type Account = (typeof ACCOUNTS)[number];
export const CASH_SOURCES = ["manual", "health", "breeding", "flock_health", "salary", "sale", "buyer_payment", "inventory", "inventory_return", "supplier_payment", "cash_put", "cash_take", "cash_count", "cash_deposit", "cash_withdraw", "bank_deposit", "bank_withdraw"] as const;
export type CashSource = (typeof CASH_SOURCES)[number];
export type CashLine = { cash_date: string; amount: number; source: CashSource; category: string | null; description: string | null; source_id: string; account: Account };
export type CashStart = { start_date: string; amount: number; bank_amount: number };
/** One day of the cash and bank sheet. */
export type SheetDay = Record<"cash_open" | "cash_in" | "cash_out" | "cash_close" | "receivable" | "payable" | "bank_open" | "bank_in" | "bank_out" | "bank_close", number> & { day: string };

type Ctx = Pick<FarmContext, "supabase" | "farm">;

/** The starting amount; null when it isn't set yet, undefined when the database doesn't have this part yet. */
export async function cashStart({ supabase, farm }: Ctx): Promise<CashStart | null | undefined> {
  const { data, error } = await supabase.from("cash_openings").select("start_date, amount, bank_amount").eq("farm_id", farm.id).maybeSingle();
  if (error?.code === "PGRST205" || error?.code === "42P01" || error?.code === "42703") return undefined;
  if (error) throw new Error(error.message);
  return data as CashStart | null;
}

/** Money in the cash box or the bank on the morning of `day`. */
export async function cashOn({ supabase, farm }: Ctx, day: string, account: Account): Promise<number | null> {
  const { data, error } = await supabase.rpc("account_balance", { p_farm: farm.id, p_day: day, p_account: account });
  if (error) throw new Error(error.message);
  return data === null ? null : Number(data);
}

/** What came in and went out from `from` to `to`, newest first. */
export async function cashLines({ supabase, farm }: Ctx, from: string, to: string) {
  const { data, error } = await supabase
    .from("cash_ledger")
    .select("cash_date, amount, source, category, description, source_id, account")
    .eq("farm_id", farm.id)
    .gte("cash_date", from)
    .lte("cash_date", to)
    .order("cash_date", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as CashLine[];
}

/** Every day from `from` to `to`: cash, bank, and what is owed to and by the farm that evening. */
export async function cashSheet({ supabase, farm }: Ctx, from: string, to: string): Promise<SheetDay[]> {
  const { data, error } = await supabase.rpc("cash_sheet", { p_farm: farm.id, p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return ((data ?? []) as SheetDay[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "day" ? v : Number(v)])) as SheetDay);
}

/** Cash put in the bank or taken out of it from `from` to `to`: it only changed place. */
export async function movedBetween({ supabase, farm }: Ctx, from: string, to: string): Promise<number> {
  const { data, error } = await supabase.from("cash_entries").select("amount").eq("farm_id", farm.id).in("kind", ["deposit", "withdraw"]).gte("entry_date", from).lte("entry_date", to);
  if (error) throw new Error(error.message);
  return (data ?? []).reduce((n, r) => n + Number(r.amount), 0);
}
