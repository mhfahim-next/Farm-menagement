// The receipt beside the expense form: what is typed so far, read from the form itself.
import { NEW_ITEM, purchasePaid, type PayMode } from "./trade.ts";

/** Which form is open. */
export type ReceiptKind = "stock" | "animals" | "flock" | "breeding" | "labour" | "plain";
export type ReceiptLine = { name: string; qty?: number; unit?: string; amount?: number };
export type Receipt = { date: string; lines: ReceiptLine[]; total: number; due: number; bank: boolean };
/** Names for the ids the form holds. */
export type ReceiptNames = Record<string, { name: string; unit?: string }>;

const cents = (n: number) => Math.round(n * 100) / 100;

export function readReceipt(kind: ReceiptKind, form: FormData, names: ReceiptNames): Receipt {
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  const named = (key: string) => form.getAll(key).flatMap((id) => (names[String(id)] ? [{ name: names[String(id)].name }] : []));
  const base = { due: 0, bank: text("account") === "bank" };
  const note = (key: string): ReceiptLine[] => (text(key) ? [{ name: text(key) }] : []);

  switch (kind) {
    case "stock": {
      let raw: Record<string, unknown>[] = [];
      try {
        raw = JSON.parse(text("lines") || "[]");
      } catch {
        // Nothing typed yet.
      }
      const lines = raw.flatMap((l): ReceiptLine[] => {
        const item = l.item === NEW_ITEM ? { name: String(l.name ?? "").trim(), unit: String(l.unit ?? "") } : names[String(l.item)];
        const amount = num(l.amount);
        return item?.name || amount > 0 ? [{ name: item?.name ?? "", qty: num(l.qty) || undefined, unit: item?.unit, amount }] : [];
      });
      const total = cents(lines.reduce((s, l) => s + (l.amount ?? 0), 0));
      const mode = (text("pay_mode") || "full") as PayMode;
      const paid = purchasePaid(mode, total, num(form.get("paid_amount"))) ?? total;
      return { ...base, date: text("move_date"), lines, total, due: cents(total - paid) };
    }
    case "animals":
    case "flock": {
      const who = named(kind === "animals" ? "cattle_id" : "flock_id");
      return { ...base, bank: false, date: text("record_date"), lines: [...note("product"), ...who], total: cents(num(form.get("cost")) * who.length) };
    }
    case "breeding":
      return { ...base, bank: false, date: text("event_date"), lines: [...named("cattle_id"), ...note("bull_or_semen")], total: num(form.get("cost")) };
    case "labour":
      return { ...base, date: text("paid_on"), lines: named("staff_id"), total: num(form.get("amount")) };
    default:
      return { ...base, date: text("txn_date"), lines: note("description"), total: num(form.get("amount")) };
  }
}
