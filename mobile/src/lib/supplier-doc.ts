// A supplier's account for one month, as an HTML page (shared as a PDF) and as WhatsApp text.
import { page } from "./bill-doc";
import type { MessageKey } from "./i18n/en";
import { escapeHtml as e } from "./report";
import { supplierMonth, supplierStatement, type StockMove, type Supplier, type SupplierPayment } from "./trade";

type Fmt = {
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  n: (v: number, digits?: number) => string;
  money: (v: number, currency: string) => string;
  date: (iso: string | null | undefined) => string;
};
type Farm = { name: string; location?: string | null; currency: string };
type Item = { id: string; name: string; unit: string };

/** Owed at the start, the month's entries with what is owed after each, bought, paid, and owed at the end. */
export function supplierAccount(opening: number, moves: StockMove[], payments: SupplierPayment[], from: string, to: string) {
  const oldestFirst = <T,>(list: T[]) => [...list].reverse();
  const m = supplierMonth(opening, supplierStatement(opening, oldestFirst(moves), oldestFirst(payments)), from, to);
  let bought = 0;
  let paid = 0;
  for (const l of m.lines) {
    if (l.kind === "payment") {
      paid += Number(l.payment.amount);
      continue;
    }
    const sign = l.move.move_type === "return" ? -1 : 1;
    bought += sign * Number(l.move.total_cost ?? 0);
    paid += sign * Number(l.move.paid_amount ?? l.move.total_cost ?? 0);
  }
  return { ...m, from, bought: Math.round(bought * 100) / 100, paid: Math.round(paid * 100) / 100 };
}
export type SupplierAccount = ReturnType<typeof supplierAccount>;
export type AccountLine = SupplierAccount["lines"][number];

/** What a due reads like; paid in advance is said in words, not with a minus. */
export const dueText = (v: number, f: Fmt, currency: string) => (v < 0 ? f.t("sup.advanceGiven", { amount: f.money(-v, currency) }) : f.money(v, currency));

export function lineTitle(l: AccountLine, items: Item[], f: Fmt) {
  if (l.kind === "payment") return `${f.t("sup.paymentWord")} · ${f.t(`pay.${l.payment.method}`)}`;
  const item = items.find((i) => i.id === l.move.item_id);
  return `${l.move.move_type === "return" ? `${f.t("stock.move.return")}: ` : ""}${item?.name ?? ""} ${f.n(Number(l.move.quantity), 2)} ${item ? f.t(`unit.${item.unit}` as MessageKey) : ""}`.trim();
}
export function lineAmount(l: AccountLine, f: Fmt, currency: string) {
  if (l.kind === "payment") return `−${f.money(Number(l.payment.amount), currency)}`;
  return `${l.move.move_type === "return" ? "−" : ""}${f.money(Number(l.move.total_cost ?? 0), currency)}`;
}

export function accountText(a: SupplierAccount, month: string, farm: Farm, s: Supplier, f: Fmt) {
  return [
    f.t("sup.waAccount", { name: s.name, farm: farm.name, month }),
    `${f.t("sup.startDue")}: ${dueText(a.opening, f, farm.currency)}`,
    `${f.t("sup.monthBought")}: ${f.money(a.bought, farm.currency)}`,
    `${f.t("sup.monthPaid")}: ${f.money(a.paid, farm.currency)}`,
    `${f.t("sup.endDue")}: ${dueText(a.closing, f, farm.currency)}`,
  ].join("\n");
}

export function accountHtml(a: SupplierAccount, month: string, farm: Farm, s: Supplier, items: Item[], f: Fmt) {
  const due = (v: number) => e(dueText(v, f, farm.currency));
  const m = (v: number) => e(f.money(v, farm.currency));
  const line = (l: AccountLine) => {
    const then = l.kind === "purchase" ? Number(l.move.paid_amount ?? l.move.total_cost ?? 0) : 0;
    const note = then > 0 && l.kind === "purchase" ? `<div class="muted">${e(f.t(l.move.move_type === "return" ? "sup.refundedThen" : "sup.paidThen", { amount: f.money(then, farm.currency) }))}</div>` : "";
    return `<tr><td>${e(f.date(l.date))}</td><td>${e(lineTitle(l, items, f))}${note}</td><td class="n">${e(lineAmount(l, f, farm.currency))}</td><td class="n">${due(l.balance)}</td></tr>`;
  };
  return page(
    `<div class="head"><div><h1>${e(farm.name)}</h1>${farm.location ? `<div class="muted">${e(farm.location)}</div>` : ""}</div><div class="n"><b>${e(f.t("sup.account"))}</b><div>${e(month)}</div></div></div>` +
      `<p>${e(f.t("sup.supplier"))}: <b>${e(`${s.name}${s.phone ? ` · ${s.phone}` : ""}`)}</b></p>` +
      `<table><tr><th>${e(f.t("bill.date"))}</th><th>${e(f.t("bill.item"))}</th><th class="n">${e(f.t("bill.amount"))}</th><th class="n">${e(f.t("bill.balance"))}</th></tr>` +
      `<tr><td>${e(f.date(a.from))}</td><td>${e(f.t("sup.startDue"))}</td><td></td><td class="n">${due(a.opening)}</td></tr>${a.lines.map(line).join("")}</table>` +
      `<table><tr><td>${e(f.t("sup.monthBought"))}</td><td class="n">${m(a.bought)}</td></tr><tr><td>${e(f.t("sup.monthPaid"))}</td><td class="n">${m(a.paid)}</td></tr><tr class="tot"><td>${e(f.t("sup.endDue"))}</td><td class="n">${due(a.closing)}</td></tr></table>`,
  );
}
