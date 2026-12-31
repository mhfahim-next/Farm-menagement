import "server-only";
import type { ReactNode } from "react";
import { BarChart } from "@/components/charts/bar-chart";
import { BarList } from "@/components/charts/bar-list";
import Link from "@/components/local-link";
import { Badge, ButtonLink, Card, StatCard, Table, Td } from "@/components/ui";
import { requireFarm, STAFF } from "@/lib/auth";
import { addMonths } from "@/lib/bill";
import { milkingCategories } from "@/lib/cattle";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { milkLitres } from "@/lib/milk-stock";
import { loadMilkStock } from "@/lib/milk-stock-data";
import * as data from "@/lib/overview-data";
import { monthResults } from "@/lib/profit";
import { countBirths, milkPerCow } from "@/lib/report-sums";
import { daysLeft, isLow, type ItemKind } from "@/lib/trade";
import { countKinds, nameEnding, type WidgetId } from "@/lib/widgets";

type Ctx = Awaited<ReturnType<typeof requireFarm>>;
type I18n = Awaited<ReturnType<typeof getI18n>>;
type Tools = { ctx: Ctx; i18n: I18n; money: (n: number) => string; /** Links to pages only farm staff may open stay plain for others. */ staff: (path: string) => string | undefined };

const add = (rows: number[]) => rows.reduce((s, n) => s + n, 0);
const days = (n: number) => Array.from({ length: n }, (_, i) => today(i - n + 1));

/** Seven days as columns, each with its number and weekday. */
function Week({ rows, format, weekday }: { rows: { day: string; value: number }[]; format: (v: number) => string; weekday: (day: string) => string }) {
  const max = Math.max(...rows.map((d) => d.value), 1);
  return (
    <div className="flex h-40 items-end gap-2">
      {rows.map((d) => (
        <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
          <span className="text-xs tabular-nums text-stone-600">{d.value ? format(d.value) : ""}</span>
          <div className="relative w-full flex-1">
            <div className="absolute inset-x-0 bottom-0 rounded-t bg-emerald-600" style={{ height: `${Math.max((d.value / max) * 100, 2)}%` }} />
          </div>
          <span className="text-xs text-stone-600">{weekday(d.day)}</span>
        </div>
      ))}
    </div>
  );
}

/** Milk or eggs over 7 days, 30 days or 12 months: the same three charts. */
function Production({ i18n, kind, span, rows, href }: { i18n: I18n; kind: "milk" | "eggs"; span: 7 | 30 | 365; rows: { key: string; value: number }[]; href?: string }) {
  const { t, f, locale } = i18n;
  const digits = kind === "milk" ? 1 : 0;
  const amount = (n: number) => (kind === "milk" ? t("common.litersShort", { n: f.number(n, digits) }) : t("widget.eggs", { n: f.number(n) }));
  const title = t(`widget.name.${kind}${span}`);
  const total = add(rows.map((r) => r.value));
  // Days nothing was written down don't pull the average down; today isn't over yet, unless it is all there is.
  const written = rows.filter((r) => r.value > 0);
  const full = written.filter((r) => r.key !== today());
  const counted = full.length ? full : written;
  return (
    <Card title={title} action={href && <ButtonLink href={href} variant="secondary" className="print:hidden">{t(kind === "milk" ? "overview.recordMilk" : "overview.logEggs")}</ButtonLink>}>
      {total === 0 ? (
        <p className="py-4 text-sm text-stone-500">{t("widget.nothingYet")}</p>
      ) : (
        <>
          {span === 7 && <Week rows={rows.map((r) => ({ day: r.key, value: r.value }))} format={(v) => f.number(v)} weekday={f.weekday} />}
          {span === 30 && <BarChart title={title} data={rows.map((r) => ({ key: r.key, label: f.date(r.key), value: Math.round(r.value * 10) / 10 }))} valueLabel={t(kind === "milk" ? "sales.unitName.litre" : "sales.unitName.piece")} locale={locale} />}
          {span === 365 && (
            <BarList
              empty=""
              rows={[...rows].reverse().map((r, i) => ({ label: i ? f.month(r.key) : t("widget.soFar", { month: f.month(r.key) }), value: r.value, display: r.value ? amount(r.value) : "—" }))}
            />
          )}
          <p className="mt-3 text-sm text-stone-600">
            {t("period.total")} <span className="font-semibold text-stone-900">{amount(total)}</span>
            {span !== 365 && (
              <>
                {" · "}
                {t("widget.perDay")} <span className="font-semibold text-stone-900">{amount(add(counted.map((r) => r.value)) / counted.length)}</span>
              </>
            )}
          </p>
        </>
      )}
    </Card>
  );
}

async function production(tools: Tools, kind: "milk" | "eggs", span: 7 | 30 | 365) {
  let rows: { key: string; value: number }[];
  if (span === 365) {
    rows = (await data.yearOfMonths()).map((m) => ({ key: m.month, value: Number(kind === "milk" ? m.milk_litres : m.eggs_collected) }));
    // The empty months before the farm began writing things down.
    const first = rows.findIndex((r) => r.value > 0);
    rows = rows.slice(Math.max(0, first));
  } else {
    const by = new Map<string, number>();
    if (kind === "milk") for (const m of await data.milkOf(span)) by.set(m.record_date, (by.get(m.record_date) ?? 0) + Number(m.quantity_liters));
    else for (const e of await data.eggsOf(span)) by.set(e.log_date, (by.get(e.log_date) ?? 0) + Number(e.eggs_collected));
    rows = days(span).map((key) => ({ key, value: by.get(key) ?? 0 }));
  }
  return <Production i18n={tools.i18n} kind={kind} span={span} rows={rows} href={tools.staff(kind === "milk" ? "/dashboard/milk" : "/dashboard/flocks")} />;
}

const List = ({ children }: { children: ReactNode }) => <ul className="divide-y divide-stone-100 text-sm">{children}</ul>;
const Line = ({ left, right }: { left: ReactNode; right: ReactNode }) => (
  <li className="flex items-center justify-between gap-3 py-2">
    <span className="min-w-0 [overflow-wrap:anywhere]">{left}</span>
    <span className="shrink-0 tabular-nums">{right}</span>
  </li>
);
const Name = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="font-medium text-emerald-700 hover:underline">{children}</Link>
);
/** The sum of a whole list, of which only the first five are shown. */
const Total = ({ more, amount, t }: { more: number; amount: string; t: I18n["t"] }) => (
  <p className="mt-2 flex justify-between gap-3 border-t border-stone-300 pt-2 text-sm font-semibold">
    <span>{t("period.total")}{more > 0 && <span className="font-normal text-stone-500"> · {t("widget.moreRows", { n: more })}</span>}</span>
    <span className="tabular-nums">{amount}</span>
  </p>
);
const Calm = ({ children }: { children: ReactNode }) => <p className="text-sm text-stone-500">{children}</p>;

/** Today's milk or eggs, and how that compares with yesterday. */
async function producedToday({ i18n: { t, f }, staff }: Tools, kind: "milk" | "eggs") {
  const on = (day: string) => (rows: { day: string; n: number }[]) => add(rows.filter((r) => r.day === day).map((r) => r.n));
  const rows = kind === "milk" ? (await data.milkOf(7)).map((m) => ({ day: m.record_date, n: Number(m.quantity_liters) })) : (await data.eggsOf(7)).map((e) => ({ day: e.log_date, n: Number(e.eggs_collected) }));
  const [now, before] = [on(today())(rows), on(today(-1))(rows)];
  const show = (n: number) => (kind === "milk" ? t("common.litersShort", { n: f.number(n, 1) }) : f.number(n));
  return <StatCard href={staff(kind === "milk" ? "/dashboard/milk" : "/dashboard/flocks")} label={t(kind === "milk" ? "overview.milkToday" : "overview.eggsToday")} value={show(now)} hint={t("widget.yesterday", { n: show(before) })} />;
}

const DRAW: Record<WidgetId, (tools: Tools) => ReactNode | Promise<ReactNode>> = {
  quick: ({ ctx: { farm }, i18n: { t } }) => {
    const blue = "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200";
    const green = "border-emerald-200 bg-emerald-50 text-emerald-800";
    const all = [
      ...(farm.has_dairy ? [{ href: "/dashboard/milk", icon: "🥛", label: t("widget.writeMilk"), tone: blue }] : []),
      ...(farm.has_layer ? [{ href: "/dashboard/flocks", icon: "🥚", label: t("widget.writeEggs"), tone: blue }] : []),
      { href: "/dashboard/sales/new", icon: "🧾", label: t("money.addSale"), tone: green },
      { href: "/dashboard/finance/new", icon: "➖", label: t("money.addExpense"), tone: "border-red-200 bg-red-50 text-red-700" },
      { href: "/dashboard/sales/payment", icon: "💵", label: t("money.gotDue"), tone: "border-amber-200 bg-amber-50 text-amber-800" },
    ];
    if (all.length % 2) all.push({ href: "/dashboard/finance/other", icon: "⋯", label: t("money.other"), tone: "border-stone-200 bg-white text-stone-800" });
    return (
      <nav aria-label={t("widget.name.quick")} className={`grid grid-cols-2 gap-2 sm:gap-3 ${all.length > 4 ? "lg:grid-cols-6" : "lg:grid-cols-4"}`}>
        {all.map((a) => (
          <Link key={a.href} href={a.href} className={`flex min-h-16 items-center gap-2.5 rounded-xl border px-3 py-2.5 font-semibold leading-tight hover:brightness-95 ${a.tone}`}>
            <span aria-hidden className="shrink-0 text-2xl">{a.icon}</span>
            <span className="min-w-0">{a.label}</span>
          </Link>
        ))}
      </nav>
    );
  },

  todo: async ({ ctx: { farm }, i18n: { t } }) => {
    const rows = await data.reminders();
    return (
      <Card title={t("widget.name.todo")} action={rows.length > 0 && <ButtonLink href="/dashboard/health" variant="secondary" className="print:hidden">{t("nav.health")}</ButtonLink>}>
        {rows.length === 0 ? <Calm>{t("overview.allCaughtUp")}</Calm> : (
          <List>
            {rows.slice(0, 5).map((r) => (
              <Line key={r.key} left={<><Name href={`/dashboard/${farm.has_goat && !farm.has_dairy && !farm.has_fattening ? "goats" : "cattle"}/${r.animal}`}>{r.name}</Name> <span className="text-stone-600">— {r.title}</span></>} right={<Badge tone={r.tone}>{r.status}</Badge>} />
            ))}
          </List>
        )}
        {rows.length > 5 && <p className="mt-2 text-xs text-stone-500">{t("overview.more", { n: rows.length - 5 })}</p>}
      </Card>
    );
  },

  calving: async ({ i18n: { t, f } }) => {
    const until = today(60);
    const rows = ((await data.board())?.cows ?? [])
      .flatMap((c) => (c.status.expectedCalving && c.status.expectedCalving <= until ? [{ ...c, on: c.status.expectedCalving }] : []))
      .sort((a, b) => a.on.localeCompare(b.on));
    return (
      <Card title={t("widget.name.calving")} description={t("widget.calvingDesc")}>
        {rows.length === 0 ? <Calm>{t("widget.noCalving")}</Calm> : (
          <List>
            {rows.slice(0, 5).map((c) => (
              <Line key={c.id} left={<Name href={`/dashboard/cattle/${c.id}`}>{c.tag_number}{c.name ? ` · ${c.name}` : ""}</Name>} right={f.date(c.on)} />
            ))}
          </List>
        )}
      </Card>
    );
  },

  present: async ({ ctx: { supabase, farm }, i18n: { t, o } }) => {
    const [staff, marked] = await Promise.all([
      supabase.from("staff").select("id, name").eq("farm_id", farm.id).eq("active", true).order("name"),
      supabase.from("staff_attendance").select("staff_id, status").eq("farm_id", farm.id).eq("att_date", today()),
    ]);
    if (staff.error || marked.error) throw new Error((staff.error ?? marked.error)!.message);
    const status = new Map(marked.data.map((m) => [m.staff_id as string, m.status as string]));
    return (
      <Card title={t("widget.name.present")} action={staff.data.length > 0 && <ButtonLink href="/dashboard/staff/attendance" variant="secondary" className="print:hidden">{t("staff.attendanceButton")}</ButtonLink>}>
        {staff.data.length === 0 ? <Calm>{t("staff.emptyTitle")}</Calm> : (
          <List>
            {staff.data.map((s) => {
              const st = status.get(s.id);
              return <Line key={s.id} left={s.name} right={<Badge tone={!st ? "default" : st === "present" ? "green" : st === "absent" ? "red" : "amber"}>{st ? o("attendance_status", st) : t("widget.notMarked")}</Badge>} />;
            })}
          </List>
        )}
      </Card>
    );
  },

  milktoday: (tools) => producedToday(tools, "milk"),
  eggstoday: (tools) => producedToday(tools, "eggs"),
  milksoldtoday: async ({ i18n: { t, f }, money, staff }) => {
    const rows = (await data.soldToday()).filter((s) => s.product === "milk");
    const litres = add(rows.map((s) => milkLitres(Number(s.quantity), s.unit)));
    return <StatCard href={staff("/dashboard/sales")} label={t("widget.name.milksoldtoday")} value={t("common.litersShort", { n: f.number(litres, 1) })} hint={rows.length ? money(add(rows.map((s) => Number(s.amount)))) : undefined} />;
  },
  milkmonth: async ({ i18n: { t, f }, staff }) => {
    const made = Number((await data.yearOfMonths()).at(-1)?.milk_litres ?? 0);
    const past = Number(today().slice(8));
    return <StatCard href={staff("/dashboard/milk")} label={t("widget.name.milkmonth")} value={t("common.litersShort", { n: f.number(made, 1) })} hint={made > 0 ? `${t("widget.perDay")} ${t("common.litersShort", { n: f.number(made / past, 1) })}` : undefined} />;
  },
  milksoldmonth: async ({ i18n: { t, f }, staff }) => {
    const m = (await data.yearOfMonths()).at(-1);
    const [sold, made] = [Number(m?.milk_sold_litres ?? 0), Number(m?.milk_litres ?? 0)];
    return <StatCard href={staff(`/dashboard/sales?month=${today().slice(0, 7)}`)} label={t("widget.name.milksoldmonth")} value={t("common.litersShort", { n: f.number(sold, 1) })} hint={made > 0 ? t("widget.ofMade", { n: f.number(made, 1) }) : undefined} />;
  },
  milkvaluemonth: async ({ i18n: { t, f }, ctx, money, staff }) => {
    const m = (await data.yearOfMonths()).at(-1);
    const [value, sold] = [Number(m?.milk_sales_amount ?? 0), Number(m?.milk_sold_litres ?? 0)];
    return <StatCard href={staff(`/dashboard/sales?month=${today().slice(0, 7)}`)} label={t("widget.name.milkvaluemonth")} value={money(value)} tone="good" hint={sold > 0 ? t("widget.avgPrice", { amount: f.moneyExact(value / sold, ctx.farm.currency) }) : undefined} />;
  },
  litrecost: async ({ i18n: { t, f }, ctx: { farm }, staff }) => {
    const m = (await data.yearOfMonths()).at(-1);
    const r = m && monthResults(m, farm.has_dairy, farm.has_layer, Boolean(farm.has_fattening || farm.has_goat || farm.has_broiler)).dairy;
    const exact = (n: number) => (n < 0 ? `−${f.moneyExact(-n, farm.currency)}` : f.moneyExact(n, farm.currency));
    return <StatCard href={staff(`/dashboard/profit?month=${today().slice(0, 7)}`)} label={t("widget.name.litrecost")} value={r?.costPerUnit != null ? exact(r.costPerUnit) : "—"} hint={r?.profitPerUnit != null ? t("widget.litreProfit", { amount: exact(r.profitPerUnit) }) : undefined} />;
  },
  eggsmonth: async ({ i18n: { t, f }, staff }) => (
    <StatCard href={staff("/dashboard/flocks")} label={t("widget.name.eggsmonth")} value={f.number(Number((await data.yearOfMonths()).at(-1)?.eggs_collected ?? 0))} />
  ),
  eggssoldmonth: async ({ i18n: { t, f }, money, staff }) => {
    const m = (await data.yearOfMonths()).at(-1);
    const value = Number(m?.egg_sales_amount ?? 0);
    return <StatCard href={staff(`/dashboard/sales?month=${today().slice(0, 7)}`)} label={t("widget.name.eggssoldmonth")} value={f.number(Number(m?.eggs_sold ?? 0))} hint={value > 0 ? money(value) : undefined} />;
  },
  milkstock: async ({ ctx, i18n: { t, f }, staff }) => {
    const stock = await loadMilkStock(ctx);
    return <StatCard href={staff("/dashboard/milk")} label={t("mstock.title")} value={stock ? t("common.litersShort", { n: f.number(stock.now, 1) }) : "—"} hint={stock ? undefined : t("widget.notStarted")} />;
  },
  milk7: (tools) => production(tools, "milk", 7),
  milk30: (tools) => production(tools, "milk", 30),
  milk365: (tools) => production(tools, "milk", 365),
  eggs7: (tools) => production(tools, "eggs", 7),
  eggs30: (tools) => production(tools, "eggs", 30),
  eggs365: (tools) => production(tools, "eggs", 365),
  milkingcows: async ({ i18n: { t, f, rows }, staff }) => {
    const [milk, dry, animals] = await Promise.all([data.milkOf(7), data.dryCows(), data.herd()]);
    // Since yesterday: today's milk may not be written down yet.
    const recent = milk.filter((m) => m.record_date >= today(-1) && Number(m.quantity_liters) > 0);
    // Written for the herd as a whole: every cow that isn't dry.
    const kinds = milkingCategories(rows);
    const giving = recent.some((m) => m.cattle_id === null) ? new Set(animals.filter((a) => kinds.includes(a.category) && !dry.has(a.id)).map((a) => a.id)) : new Set(recent.map((m) => m.cattle_id));
    const resting = animals.filter((a) => dry.has(a.id)).length;
    return <StatCard href={staff("/dashboard/milk")} label={t("widget.name.milkingcows")} value={f.number(giving.size)} hint={resting ? t("widget.dry", { n: f.number(resting) }) : undefined} />;
  },
  topcows: async ({ i18n: { t, f } }) => {
    const [milk, animals] = await Promise.all([data.milkOf(30), data.herd()]);
    const names = new Map(animals.map((a) => [a.id, `${a.tag_number}${a.name ? ` · ${a.name}` : ""}`]));
    const best = milkPerCow(milk, { from: today(-29), to: today() }).filter((c) => names.has(c.cow)).slice(0, 5);
    return (
      <Card title={t("widget.name.topcows")} description={t("widget.topcowsDesc")}>
        <BarList empty={t("widget.nothingYet")} rows={best.map((c) => ({ label: names.get(c.cow)!, value: c.avg, display: t("common.litersShort", { n: f.number(c.avg, 1) }) }))} />
      </Card>
    );
  },

  moneynow: async ({ i18n: { t }, money, staff }) => {
    const { started, days: d } = await data.moneyNow();
    const sum = d ? d.cash_close + d.bank_close : null;
    return <StatCard href={sum === null && !started ? staff("/dashboard/finance/cash") : staff("/dashboard/finance")} label={t("widget.name.moneynow")} value={sum === null ? "—" : sum < 0 ? `−${money(-sum)}` : money(sum)} tone={sum !== null && sum < 0 ? "bad" : "default"} hint={d ? t("widget.cashBank", { cash: money(d.cash_close), bank: money(d.bank_close) }) : t("widget.notStarted")} />;
  },
  cashbalance: (tools) => balance(tools, "cash"),
  bankbalance: (tools) => balance(tools, "bank"),
  balancetoday: async ({ i18n: { t }, money }) => {
    const { days: d } = await data.moneyNow();
    const some = (n: number) => (n ? signed(n, money) : "—");
    return (
      <Card title={t("widget.name.balancetoday")}>
        {!d ? <Calm>{t("widget.notStarted")}</Calm> : (
          <>
            <Pairs
              head={["", t("cash.accountName.cash"), t("cash.accountName.bank")]}
              rows={[
                [t("money.morning"), signed(d.cash_open, money), signed(d.bank_open, money)],
                [t("cash.came"), some(d.cash_in), some(d.bank_in)],
                [t("cash.went"), some(d.cash_out), some(d.bank_out)],
                [t("widget.nowThere"), signed(d.cash_close, money), signed(d.bank_close, money)],
              ]}
            />
            <Total more={0} t={t} amount={signed(d.cash_close + d.bank_close, money)} />
          </>
        )}
      </Card>
    );
  },
  balance7: async ({ i18n: { t, f }, money }) => {
    const rows = [...(await data.weekOfMoney())].reverse();
    return (
      <Card title={t("widget.name.balance7")} description={t("widget.balance7Desc")}>
        {rows.length === 0 ? <Calm>{t("widget.notStarted")}</Calm> : (
          <Pairs head={["", t("cash.accountName.cash"), t("cash.accountName.bank")]} rows={rows.map((d) => [<Name key={d.day} href={`/dashboard/finance?day=${d.day}`}>{f.date(d.day)}</Name>, signed(d.cash_close, money), signed(d.bank_close, money)])} />
        )}
      </Card>
    );
  },
  networth: async ({ i18n: { t }, money, staff }) => {
    const [{ days: d }, get, shops, wages] = await Promise.all([data.moneyNow(), data.owing(), data.owed(), data.wagesDue()]);
    const sum = (rows: { due: number }[]) => add(rows.map((r) => Number(r.due)));
    const n = d && d.cash_close + d.bank_close + sum(get) - sum(shops) - sum(wages);
    return <StatCard href={staff("/dashboard/finance")} label={t("widget.name.networth")} value={n === null ? "—" : signed(n, money)} tone={n !== null && n < 0 ? "bad" : "default"} hint={t(n === null ? "widget.notStarted" : "widget.networthHint")} />;
  },
  owedtome: async ({ i18n: { t, f }, money, staff }) => {
    const rows = await data.owing();
    return <StatCard href={staff("/dashboard/sales")} label={t("money.owedToMe")} value={money(add(rows.map((b) => Number(b.due))))} tone={rows.length ? "warn" : "default"} hint={rows.length ? t("widget.buyers", { n: f.number(rows.length) }) : undefined} />;
  },
  iowe: async ({ i18n: { t, f }, money, staff }) => {
    const rows = await data.owed();
    return <StatCard href={staff("/dashboard/inventory")} label={t("money.iOwe")} value={money(add(rows.map((s) => Number(s.due))))} tone={rows.length ? "bad" : "default"} hint={rows.length ? t("widget.shops", { n: f.number(rows.length) }) : undefined} />;
  },
  soldtoday: async ({ i18n: { t }, money, staff }) => {
    const rows = await data.soldToday();
    const due = add(rows.map((s) => Math.max(0, Number(s.amount) - Number(s.paid_amount))));
    return <StatCard href={staff("/dashboard/sales")} label={t("widget.name.soldtoday")} value={money(add(rows.map((s) => Number(s.amount))))} tone="good" hint={due > 0 ? t("widget.onCredit", { amount: money(due) }) : undefined} />;
  },
  spenttoday: async ({ i18n: { t }, money, staff }) => {
    const rows = (await data.thisMonthEntries()).filter((x) => x.txn_date === today() && x.txn_type === "expense");
    return <StatCard href={staff("/dashboard/finance")} label={t("widget.name.spenttoday")} value={money(add(rows.map((x) => Number(x.amount))))} tone="bad" />;
  },
  receivedmonth: async ({ i18n: { t }, money, staff }) => {
    const { sales, dues } = await data.receivedThisMonth();
    return <StatCard href={staff(`/dashboard/sales?month=${today().slice(0, 7)}`)} label={t("widget.name.receivedmonth")} value={money(sales + dues)} tone="good" hint={dues > 0 ? t("widget.ofDues", { amount: money(dues) }) : undefined} />;
  },
  incomemonth: (tools) => month(tools, "income"),
  spentmonth: (tools) => month(tools, "expense"),
  profitmonth: (tools) => month(tools, "profit"),
  duelist: async ({ i18n: { t }, money, staff }) => {
    const rows = await data.owing();
    const href = staff("/dashboard/sales/payment");
    return (
      <Card title={t("widget.name.duelist")} action={href && rows.length > 0 && <ButtonLink href={href} variant="secondary" className="print:hidden">{t("money.gotDue")}</ButtonLink>}>
        {rows.length === 0 ? <Calm>{t("widget.noDues")}</Calm> : (
          <>
            <List>
              {rows.slice(0, 5).map((b) => <Line key={b.id} left={<Name href={`/dashboard/sales/buyers/${b.id}`}>{b.name}</Name>} right={<span className="text-amber-800">{money(Number(b.due))}</span>} />)}
            </List>
            <Total more={rows.length - 5} t={t} amount={money(add(rows.map((b) => Number(b.due))))} />
          </>
        )}
      </Card>
    );
  },
  owelist: async ({ i18n: { t }, money, staff }) => {
    const [shops, workers] = await Promise.all([data.owed(), data.wagesDue()]);
    const rows = [
      ...shops.map((s) => ({ key: s.id, href: `/dashboard/inventory/suppliers/${s.id}`, name: s.name, due: Number(s.due), wage: false })),
      ...workers.map((w) => ({ key: w.id, href: `/dashboard/staff/${w.id}`, name: w.name, due: w.due, wage: true })),
    ].sort((x, y) => y.due - x.due);
    const href = staff("/dashboard/inventory/suppliers/pay");
    return (
      <Card title={t("widget.name.owelist")} action={href && shops.length > 0 && <ButtonLink href={href} variant="secondary" className="print:hidden">{t("widget.payShop")}</ButtonLink>}>
        {rows.length === 0 ? <Calm>{t("widget.oweNobody")}</Calm> : (
          <>
            <List>
              {rows.slice(0, 5).map((r) => <Line key={r.key} left={<><Name href={r.href}>{r.name}</Name>{r.wage && <span className="text-stone-500"> · {t("widget.wage")}</span>}</>} right={<span className="text-red-700">{money(r.due)}</span>} />)}
            </List>
            <Total more={rows.length - 5} t={t} amount={money(add(rows.map((r) => r.due)))} />
          </>
        )}
      </Card>
    );
  },
  spendlist: async ({ i18n: { t, o }, money }) => {
    const by = new Map<string, number>();
    for (const x of await data.thisMonthEntries()) if (x.txn_type === "expense") by.set(x.category, (by.get(x.category) ?? 0) + Number(x.amount));
    const rows = [...by].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    return (
      <Card title={t("widget.name.spendlist")}>
        <BarList empty={t("widget.noSpending")} rows={rows.slice(0, 6).map(([category, value]) => ({ label: o("finance_category", category), value, display: money(value) }))} />
        {rows.length > 0 && <Total more={0} t={t} amount={money(add(rows.map(([, n]) => n)))} />}
      </Card>
    );
  },
  topbuyers: async ({ i18n: { t }, money }) => {
    const rows = await data.buyersThisMonth();
    return (
      <Card title={t("widget.name.topbuyers")}>
        <BarList empty={t("widget.noSales")} rows={rows.slice(0, 5).map((b) => ({ label: b.name ?? t("sales.cash"), value: b.amount, display: money(b.amount) }))} />
      </Card>
    );
  },
  money6: async ({ i18n: { t, f }, money }) => {
    const entries = await data.sixMonthsEntries();
    const now = today().slice(0, 7);
    const months = Array.from({ length: 6 }, (_, i) => addMonths(now, -i)).map((m) => {
      const of = (type: string) => add(entries.filter((x) => x.txn_type === type && x.txn_date.startsWith(m)).map((x) => Number(x.amount)));
      return { m, income: of("income"), expense: of("expense") };
    });
    const right = (label: string) => <span className="block text-right">{label}</span>;
    const num = "text-right tabular-nums";
    return (
      <Card title={t("widget.name.money6")}>
        <Table head={[t("profit.month"), right(t("finance.income")), right(t("finance.expenses")), right(t("finance.profit"))]}>
          {months.map(({ m, income, expense }) => (
            <tr key={m}>
              <Td><Name href={`/dashboard/finance?month=${m}`}>{f.month(m)}</Name></Td>
              <Td className={num}>{income ? money(income) : "—"}</Td>
              <Td className={num}>{expense ? money(expense) : "—"}</Td>
              <Td className={`${num} font-semibold ${income >= expense ? "text-emerald-700" : "text-red-600"}`}>{income < expense ? `−${money(expense - income)}` : income ? money(income - expense) : "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    );
  },

  cattle: async ({ i18n }) => {
    const cattle = (await data.herd()).filter((c) => (c.species ?? "cattle") === "cattle");
    return <StatCard href="/dashboard/cattle" label={i18n.t("widget.name.cattle")} value={i18n.f.number(cattle.length)} hint={kinds(i18n, cattle)} />;
  },
  goats: async ({ i18n }) => {
    const goats = (await data.herd()).filter((c) => (c.species ?? "cattle") !== "cattle");
    return <StatCard href="/dashboard/goats" label={i18n.t("widget.name.goats")} value={i18n.f.number(goats.length)} hint={kinds(i18n, goats)} />;
  },
  fattening: async ({ i18n }) => {
    const animals = (await data.herd()).filter((c) => c.is_fattening);
    return <StatCard href="/dashboard/fattening" label={i18n.t("widget.name.fattening")} value={i18n.f.number(animals.length)} hint={kinds(i18n, animals)} />;
  },
  pregnant: async ({ i18n: { t, f } }) => {
    const cows = (await data.board())?.cows ?? [];
    const waiting = cows.filter((c) => c.status.state === "inseminated").length;
    return <StatCard href="/dashboard/pregnancy" label={t("widget.name.pregnant")} value={f.number(cows.filter((c) => c.status.state === "pregnant").length)} hint={waiting ? t("widget.toCheck", { n: f.number(waiting) }) : undefined} />;
  },
  bornmonth: async ({ ctx, i18n }) => {
    const { young, calvings } = await data.bornThisMonth();
    const { total, unlisted } = countBirths(calvings, young);
    const hint = [kinds(i18n, young), unlisted ? i18n.t("widget.unlisted", { n: i18n.f.number(unlisted) }) : undefined].filter(Boolean).join(" · ");
    return <StatCard href="/dashboard/breeding" label={named(i18n, ctx, "bornmonth")} value={i18n.f.number(total)} hint={hint || undefined} />;
  },
  boughtmonth: async ({ ctx, i18n, money }) => {
    const animals = await data.boughtThisMonth();
    return <StatCard href="/dashboard/cattle" label={named(i18n, ctx, "boughtmonth")} value={i18n.f.number(animals.length)} hint={withAmount(i18n, animals, add(animals.map((a) => Number(a.purchase_price ?? 0))), money)} />;
  },
  soldmonth: async ({ ctx, i18n, money, staff }) => {
    const sold = await data.soldThisMonth();
    const amount = add(sold.map((x) => Number(x.sale?.amount ?? 0)));
    return <StatCard href={staff("/dashboard/sales")} label={named(i18n, ctx, "soldmonth")} value={i18n.f.number(add(sold.map((x) => x.count)))} hint={withAmount(i18n, sold.flatMap((x) => x.animal ?? []), amount, money)} />;
  },
  diedmonth: async ({ i18n }) => {
    const animals = await data.diedThisMonth();
    return <StatCard href="/dashboard/cattle" label={i18n.t("widget.name.diedmonth")} value={i18n.f.number(animals.length)} tone={animals.length ? "bad" : "default"} hint={kinds(i18n, animals)} />;
  },
  birds: async ({ i18n: { t, f }, staff }) => {
    const list = (await data.flocks()).filter((x) => x.layer);
    return <StatCard href={staff("/dashboard/flocks")} label={t("widget.name.birds")} value={f.number(add(list.map((x) => x.birds)))} hint={t("overview.activeFlocks", { n: list.length })} />;
  },
  broilers: async ({ i18n: { t, f } }) => {
    const list = (await data.flocks()).filter((x) => !x.layer);
    return <StatCard href="/dashboard/broilers" label={t("widget.name.broilers")} value={f.number(add(list.map((x) => x.birds)))} hint={t("broiler.runningCount", { n: f.number(list.length) })} />;
  },

  feedstock: (tools) => store(tools, "feedstock", ["feed", "supplement"]),
  medstock: (tools) => store(tools, "medstock", ["medicine", "vaccine"]),
  feeddays: async ({ i18n: { t, f }, staff }) => {
    const [first] = (await data.stock()).flatMap((i) => (i.kind === "feed" && daysLeft(i) !== null ? [{ name: i.name, days: daysLeft(i)! }] : [])).sort((a, b) => a.days - b.days);
    return <StatCard href={staff("/dashboard/inventory")} label={t("widget.name.feeddays")} value={first ? t("widget.days", { n: f.number(first.days) }) : "—"} tone={first && first.days <= 7 ? "bad" : "default"} hint={first?.name ?? t("widget.noFeedUse")} />;
  },
  feedmonth: async ({ i18n: { t, f }, money, staff }) => {
    const spent = (await data.thisMonthEntries()).filter((x) => x.txn_type === "expense");
    const [feed, all] = [add(spent.filter((x) => x.category === "Feed").map((x) => Number(x.amount))), add(spent.map((x) => Number(x.amount)))];
    return <StatCard href={staff("/dashboard/inventory")} label={t("widget.name.feedmonth")} value={money(feed)} tone="bad" hint={feed > 0 && all > 0 ? t("widget.shareOfCost", { pct: f.number((feed / all) * 100) }) : undefined} />;
  },
  stockvalue: async ({ i18n: { t, f }, money, staff }) => {
    const items = (await data.stock()).filter((i) => Number(i.on_hand) > 0);
    return <StatCard href={staff("/dashboard/inventory")} label={t("widget.name.stockvalue")} value={money(add(items.map((i) => Number(i.on_hand) * Number(i.avg_cost ?? 0))))} hint={t("widget.items", { n: f.number(items.length) })} />;
  },
  expiring: async ({ i18n: { t, f } }) => {
    const rows = await data.expiring();
    return (
      <Card title={t("widget.name.expiring")}>
        {rows.length === 0 ? <Calm>{t("widget.nothingExpires")}</Calm> : (
          <List>
            {rows.slice(0, 5).map((x, i) => (
              <Line key={i} left={<><Name href={`/dashboard/inventory/${x.item.id}`}>{x.item.name}</Name> <span className="text-stone-500">· {f.number(x.left, 2)} {t(`stock.unit.${x.item.unit}`)}</span></>} right={<span className={x.on < today() ? "text-red-700" : "text-amber-800"}>{x.on < today() ? `${t("reports.sum.expired")}: ` : ""}{f.date(x.on)}</span>} />
            ))}
          </List>
        )}
      </Card>
    );
  },
  lowstock: async ({ i18n: { t, f } }) => {
    const rows = await data.lowStock();
    return (
      <Card title={t("overview.lowStockTitle")} action={rows.length > 0 && <ButtonLink href="/dashboard/inventory" variant="secondary" className="print:hidden">{t("nav.inventory")}</ButtonLink>}>
        {rows.length === 0 ? <Calm>{t("widget.stockFine")}</Calm> : (
          <List>
            {rows.slice(0, 5).map((i) => <Line key={i.id} left={<Name href={`/dashboard/inventory/${i.id}`}>{i.name}</Name>} right={<span className="text-red-700">{f.number(Number(i.on_hand), 2)} {t(`stock.unit.${i.unit as "kg"}`)}</span>} />)}
          </List>
        )}
      </Card>
    );
  },
  wagesdue: async ({ i18n: { t }, money }) => (
    <StatCard href="/dashboard/staff" label={t("widget.name.wagesdue")} value={money(add((await data.wagesDue()).map((w) => w.due)))} hint={t("widget.wagesHint")} />
  ),
};

/** "11 cows · 4 heifers · 2 bulls": how many of each type, under a number. */
function kinds({ t, f, o, rows }: I18n, animals: Parameters<typeof countKinds>[0]) {
  const list = countKinds(animals, rows("cattle_category").map((r) => r.value), today());
  if (list.length === 0) return undefined;
  return list.map((k) => t("widget.kind", { n: f.number(k.n), kind: k.calf ? t("widget.bullCalf") : o("cattle_category", k.category) })).join(" · ");
}

const signed = (n: number, money: Tools["money"]) => (n < 0 ? `−${money(-n)}` : money(n));

/** What is in the cash box, or in the bank with bKash and the like, right now. */
async function balance({ i18n: { t }, money, staff }: Tools, account: "cash" | "bank") {
  const { days: d } = await data.moneyNow();
  const n = d ? d[`${account}_close`] : null;
  const change = d ? d[`${account}_close`] - d[`${account}_open`] : 0;
  return <StatCard href={staff(d ? "/dashboard/finance" : "/dashboard/finance/cash")} label={t(`widget.name.${account}balance`)} value={n === null ? "—" : signed(n, money)} tone={n !== null && n < 0 ? "bad" : "default"} hint={!d ? t("widget.notStarted") : change ? t(change > 0 ? "widget.upToday" : "widget.downToday", { amount: money(Math.abs(change)) }) : undefined} />;
}

/** A few lines with two sums each, narrow enough for a phone. The last column lines up with the numbers above it. */
function Pairs({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-stone-200 text-xs text-stone-500">
          {head.map((h, i) => <th key={i} className={`py-1.5 font-medium ${i ? "pl-3 text-right" : "text-left"}`}>{h}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-stone-100">
        {rows.map((r, n) => (
          <tr key={n}>
            {r.map((c, i) => <td key={i} className={`py-2 ${i ? "pl-3 text-right font-medium tabular-nums" : "text-stone-700"}`}>{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What is in store of some kinds; what runs out first is on top. */
async function store({ i18n: { t, f }, staff }: Tools, name: "feedstock" | "medstock", which: ItemKind[]) {
  const items = (await data.stock()).filter((i) => which.includes(i.kind)).map((i) => ({ ...i, days: daysLeft(i) }));
  items.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || a.name.localeCompare(b.name));
  const feed = name === "feedstock"; // given every day, bought now and then
  const href = staff(`/dashboard/inventory/move?type=${feed ? "use" : "purchase"}`);
  return (
    <Card title={t(`widget.name.${name}`)} action={href && <ButtonLink href={href} variant="secondary" className="print:hidden">{t(feed ? "stock.addUse" : "widget.bought")}</ButtonLink>}>
      {items.length === 0 ? <Calm>{t("widget.noItems")}</Calm> : (
        <List>
          {items.slice(0, 8).map((i) => (
            <Line
              key={i.id}
              left={<><Name href={`/dashboard/inventory/${i.id}`}>{i.name}</Name>{i.days !== null && <span className={`block text-xs ${i.days <= 7 ? "text-red-700" : "text-stone-500"}`}>{t("widget.lasts", { n: f.number(i.days) })}</span>}</>}
              right={<span className={`font-medium ${isLow(i) ? "text-red-700" : "text-stone-900"}`}>{f.number(Number(i.on_hand), 2)} {t(`stock.unit.${i.unit}`)}</span>}
            />
          ))}
        </List>
      )}
      {items.length > 8 && <p className="mt-2 text-xs text-stone-500">{t("widget.moreItems", { n: items.length - 8 })}</p>}
    </Card>
  );
}

const named = ({ t }: I18n, { farm }: Ctx, id: "bornmonth" | "boughtmonth" | "soldmonth") => t(`widget.name.${id}${nameEnding(id, farm)}`);

/** The types, and the money they cost or brought in when it was written down. */
function withAmount(i18n: I18n, animals: Parameters<typeof countKinds>[0], amount: number, money: Tools["money"]) {
  return [kinds(i18n, animals), amount > 0 ? i18n.t("widget.amount", { amount: money(amount) }) : undefined].filter(Boolean).join(" · ") || undefined;
}

/** This month's income, expense or what is left. */
async function month({ i18n: { t }, money, staff }: Tools, what: "income" | "expense" | "profit") {
  const rows = await data.thisMonthEntries();
  const of = (type: string) => add(rows.filter((x) => x.txn_type === type).map((x) => Number(x.amount)));
  const [income, expense] = [of("income"), of("expense")];
  const n = what === "income" ? income : what === "expense" ? expense : income - expense;
  const label = what === "income" ? "overview.incomeMonth" : what === "expense" ? "overview.expensesMonth" : "overview.profitMonth";
  return <StatCard href={staff(`/dashboard/finance?month=${today().slice(0, 7)}`)} label={t(label)} value={n < 0 ? `−${money(-n)}` : money(n)} tone={what === "expense" || n < 0 ? "bad" : "good"} />;
}

/** One widget of the overview, with its own data. */
export async function Widget({ id }: { id: WidgetId }) {
  const [ctx, i18n] = await Promise.all([requireFarm(), getI18n()]);
  return DRAW[id]({ ctx, i18n, money: (n) => i18n.f.money(n, ctx.farm.currency), staff: (path) => (STAFF.includes(ctx.role) ? path : undefined) });
}
