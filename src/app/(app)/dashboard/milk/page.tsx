import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClickRow } from "@/components/click-row";
import Link from "@/components/local-link";
import { MilkStockCard } from "@/components/milk-stock-card";
import { PeriodBar } from "@/components/period-bar";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { requireRole, READERS } from "@/lib/auth";
import { monthBounds } from "@/lib/bill";
import { periodOf } from "@/lib/daily";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { milkList } from "@/lib/milk";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("milk.meta") };
}

export default async function MilkPage({ searchParams }: PageProps<"/dashboard/milk">) {
  const ctx = await requireRole(READERS);
  const { supabase, farm } = ctx;
  if (!farm.has_dairy) notFound();
  const { t, f } = await getI18n();
  // One calendar month, this one unless another is picked.
  const now = today();
  const { month } = await searchParams;
  const picked = typeof month === "string" && monthBounds(month) && month < now.slice(0, 7) ? month : now.slice(0, 7);
  const period = periodOf({ month: picked }, now);
  const current = period.from <= now && now <= period.to;
  const [historyRes, todayRes, earlierRes] = await Promise.all([
    supabase
      .from("milk_records")
      .select("cattle_id, record_date, session, quantity_liters")
      .eq("farm_id", farm.id)
      .gte("record_date", period.from)
      .lte("record_date", period.to)
      .order("record_date", { ascending: false }),
    current ? null : supabase.from("milk_records").select("quantity_liters").eq("farm_id", farm.id).eq("record_date", now),
    supabase.from("milk_records").select("id").eq("farm_id", farm.id).lt("record_date", period.from).limit(1),
  ]);

  const history = historyRes.data ?? [];

  const days = milkList(history, now, Array.from({ length: 7 }, (_, i) => today(-i)).filter((d) => d >= period.from && d <= period.to), Boolean(earlierRes.data?.length));
  const written = days.filter((d) => d.cows > 0 || d.herd).length;
  const todays = todayRes ? (todayRes.data ?? []) : history.filter((r) => r.record_date === now);
  const total = history.reduce((s, r) => s + Number(r.quantity_liters), 0);
  const liters = (n: number, digits = 1) => t("common.litersShort", { n: f.number(n, digits) });

  const litresOrDash = (n: number | null) => (n === null ? "—" : f.number(n, 1));

  return (
    <>
      <PageHeader
        title={t("milk.title")}
        description={t("milk.desc")}
        action={<ButtonLink href="/dashboard/milk/new">+ {t("milk.recordButton")}</ButtonLink>}
      />

      <PeriodBar path="/dashboard/milk" period={period} monthOnly print={false} role={ctx.role} farmName={farm.name} title={t("milk.title")} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t("milk.today")} value={liters(todays.reduce((s, r) => s + Number(r.quantity_liters), 0))} />
        <StatCard label={f.month(picked)} value={liters(total, 0)} />
        <StatCard label={t("milk.dailyAvg")} value={liters(written ? total / written : 0)} />
      </div>

      <MilkStockCard ctx={ctx} range={period} />

      <div className="mt-6">
        <Card title={t("milk.totalsTitle")}>
          {days.length === 0 ? (
            <EmptyState title={t("milk.totalsEmpty")} />
          ) : (
            <Table head={[t("milk.colDate"), t("milk.colMorning"), t("milk.colEvening"), t("milk.colTotal")]}>
              {days.map((d) =>
                d.cows === 0 && !d.herd ? (
                  <ClickRow key={d.day} href={`/dashboard/milk/new?date=${d.day}`}>
                    <Td className="bg-amber-50">
                      {f.date(d.day)}
                      <span className="block text-xs text-amber-800">{t("milk.notWritten")}</span>
                      <Link href={`/dashboard/milk/new?date=${d.day}`} className="inline-flex min-h-9 items-center text-sm font-semibold text-emerald-700 hover:underline">
                        {t("milk.writeNow")} →
                      </Link>
                    </Td>
                    <Td className="bg-amber-50">—</Td>
                    <Td className="bg-amber-50">—</Td>
                    <Td className="bg-amber-50">—</Td>
                  </ClickRow>
                ) : (
                  <ClickRow key={d.day} href={`/dashboard/milk/new?date=${d.day}`}>
                    <Td>
                      {f.date(d.day)}
                      <span className="mt-0.5 block text-xs text-stone-500">{d.herd ? <Badge tone="blue">{t("milk.tagHerd")}</Badge> : t("milk.cowCount", { n: f.number(d.cows) })}</span>
                    </Td>
                    <Td className="tabular-nums">{litresOrDash(d.morning)}</Td>
                    <Td className="tabular-nums">{litresOrDash(d.evening)}</Td>
                    <Td className="font-medium tabular-nums">{liters(d.total)}</Td>
                  </ClickRow>
                ),
              )}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
