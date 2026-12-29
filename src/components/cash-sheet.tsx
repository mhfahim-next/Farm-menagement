import "server-only";
import { ClickRow } from "@/components/click-row";
import Link from "@/components/local-link";
import { Table, Td } from "@/components/ui";
import type { SheetDay } from "@/lib/cash";
import { getI18n } from "@/lib/i18n/server";

/** Day by day: the cash box (with dues) and the bank, each with opening, in, out and closing. */
export async function CashSheet({ rows, currency }: { rows: SheetDay[]; currency: string }) {
  const { t, f } = await getI18n();
  const money = (n: number) => (n < 0 ? `−${f.money(-n, currency)}` : f.money(n, currency));
  const some = (n: number) => (n ? money(n) : "—");
  const num = "text-right tabular-nums";
  const right = (label: string) => <span className="block text-right">{label}</span>;
  const sum = (k: keyof Omit<SheetDay, "day">) => Math.round(rows.reduce((s, r) => s + r[k], 0) * 100) / 100;
  const last = rows[rows.length - 1];
  const date = (day: string) => (
    <Td>
      <Link href={`/dashboard/finance?day=${day}`} className="whitespace-nowrap font-medium text-emerald-700 hover:underline print:text-stone-900">{f.date(day)}</Link>
    </Td>
  );
  const part = (p: "cash" | "bank") => (
    <section key={p} data-testid={`sheet-${p}`}>
      <h3 className="mb-2 mt-5 font-semibold text-stone-900 first:mt-0">{t(p === "cash" ? "cash.sheetCash" : "cash.sheetBank")}</h3>
      <Table
        head={[
          t("common.date"),
          right(t("cash.openingBalance")),
          right(t(p === "cash" ? "cash.cashIn" : "cash.bankIn")),
          right(t(p === "cash" ? "cash.cashOut" : "cash.bankOut")),
          right(t("cash.closingBalance")),
          ...(p === "cash" ? [right(t("cash.receivable")), right(t("cash.payable"))] : []),
        ]}
      >
        {rows.map((r) => (
          <ClickRow key={r.day} href={`/dashboard/finance?day=${r.day}`}>
            {date(r.day)}
            <Td className={num}>{money(r[`${p}_open`])}</Td>
            <Td className={`${num} text-emerald-700`}>{some(r[`${p}_in`])}</Td>
            <Td className={`${num} text-red-600`}>{some(r[`${p}_out`])}</Td>
            <Td className={`${num} font-medium`}>{money(r[`${p}_close`])}</Td>
            {p === "cash" && <Td className={num}>{some(r.receivable)}</Td>}
            {p === "cash" && <Td className={num}>{some(r.payable)}</Td>}
          </ClickRow>
        ))}
        <tr className="border-t-2 border-stone-300 font-semibold">
          <Td>{t("period.total")}</Td>
          <Td className={num}>{money(rows[0][`${p}_open`])}</Td>
          <Td className={num}>{money(sum(`${p}_in`))}</Td>
          <Td className={num}>{money(sum(`${p}_out`))}</Td>
          <Td className={num}>{money(last[`${p}_close`])}</Td>
          {p === "cash" && <Td className={num}>{money(last.receivable)}</Td>}
          {p === "cash" && <Td className={num}>{money(last.payable)}</Td>}
        </tr>
      </Table>
    </section>
  );
  return (
    <>
      {part("cash")}
      {part("bank")}
    </>
  );
}
