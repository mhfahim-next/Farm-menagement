import type { Metadata } from "next";
import Link from "@/components/local-link";
import { notFound } from "next/navigation";
import { ClickRow } from "@/components/click-row";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { requireFarm } from "@/lib/auth";
import { loadBreedingBoard, type CowRepro } from "@/lib/breeding-data";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { breedsAnimals } from "@/lib/modules";
import { DUE_SOON_DAYS, pregnancyBoard, type PregnancyProgress, type PregnancyStage } from "@/lib/pregnancy";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("pregnancy.meta") };
}

const stageTone: Record<PregnancyStage, "default" | "blue" | "green" | "amber" | "red"> = {
  early: "default",
  mid: "blue",
  late: "green",
  due_soon: "amber",
  overdue: "red",
};

const barTone: Record<PregnancyStage, string> = {
  early: "bg-stone-400",
  mid: "bg-sky-500",
  late: "bg-emerald-500",
  due_soon: "bg-amber-500",
  overdue: "bg-red-500",
};

export default async function PregnancyPage() {
  const { supabase, farm } = await requireFarm();
  if (!breedsAnimals(farm)) notFound();

  const { t, f, o } = await getI18n();
  const day = today();
  const { cows, rulesFor } = await loadBreedingBoard({ supabase, farm });
  const board = pregnancyBoard(cows, day, (c) => rulesFor(c.species).gestationDays);

  const dueSoon = board.filter((c) => c.pregnancy.daysLeft >= 0 && c.pregnancy.daysLeft <= DUE_SOON_DAYS).length;
  const overdue = board.filter((c) => c.pregnancy.daysLeft < 0).length;

  const label = (c: Pick<CowRepro, "tag_number" | "name">) => `${c.tag_number}${c.name ? ` · ${c.name}` : ""}`;
  const left = (p: PregnancyProgress) =>
    p.daysLeft > 1
      ? t("pregnancy.daysLeft", { n: p.daysLeft })
      : p.daysLeft === 1
        ? t("pregnancy.dueTomorrow")
        : p.daysLeft === 0
          ? t("pregnancy.dueToday")
          : p.daysLeft === -1
            ? t("pregnancy.overdueOne")
            : t("pregnancy.overdueBy", { n: -p.daysLeft });
  const days = (n: number) => (n === 1 ? t("pregnancy.oneDay") : t("pregnancy.days", { n }));
  const monthsDays = (n: number) => t("pregnancy.monthsDays", { m: Math.floor(n / 30), d: n % 30 });
  const span = (p: PregnancyProgress) => p.daysPregnant + p.daysLeft;
  const bar = (p: PregnancyProgress) => (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-stone-800"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={p.percent}
      aria-label={t("pregnancy.ofDays", { n: p.daysPregnant, total: span(p) })}
    >
      <div className={`h-full rounded-full ${barTone[p.stage]}`} style={{ width: `${p.percent}%` }} />
    </div>
  );
  const stageBadge = (p: PregnancyProgress) => (
    <>
      <Badge tone={stageTone[p.stage]}>{t(`pregnancy.stage.${p.stage}`)}</Badge>
      <span className="block text-xs text-stone-500">{t("pregnancy.trimester", { n: p.trimester })}</span>
    </>
  );
  const leftClass = (p: PregnancyProgress) =>
    p.daysLeft < 0 ? "font-semibold text-red-700" : p.daysLeft <= DUE_SOON_DAYS ? "font-semibold text-amber-700" : "text-stone-700";

  return (
    <>
      <PageHeader
        title={t("pregnancy.title")}
        description={t("pregnancy.desc")}
        action={<ButtonLink href="/dashboard/breeding/new">+ {t("breeding.recordTitle")}</ButtonLink>}
      />

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <StatCard label={t("pregnancy.statPregnant")} value={f.number(board.length)} tone="good" />
        <StatCard label={t("pregnancy.statDueSoon", { n: DUE_SOON_DAYS })} value={f.number(dueSoon)} />
        <StatCard label={t("pregnancy.statOverdue")} value={f.number(overdue)} tone={overdue ? "bad" : "default"} />
      </div>

      <div className="mt-6">
        <Card
          title={t("pregnancy.listTitle")}
          description={t("pregnancy.listDesc", { cow: rulesFor("cattle").gestationDays, goat: rulesFor("goat").gestationDays })}
        >
          {board.length === 0 ? (
            <EmptyState title={t("pregnancy.emptyTitle")}>
              {t("pregnancy.emptyBody")}{" "}
              <Link href="/dashboard/breeding" className="font-medium text-emerald-700 hover:underline">
                {t("pregnancy.goBreeding")} →
              </Link>
            </EmptyState>
          ) : (
            <>
              {/* Phones: one card per animal. */}
              <ul className="-mx-4 divide-y divide-stone-100 sm:hidden dark:divide-stone-800" data-testid="pregnancy-cards">
                {board.map((c) => {
                  const p = c.pregnancy;
                  return (
                    <li key={c.id}>
                      <Link href={`/dashboard/cattle/${c.id}`} className="block px-4 py-3 active:bg-stone-50 dark:active:bg-stone-800">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-emerald-700">{label(c)}</p>
                            <p className="text-xs text-stone-500">{o("cattle_category", c.category)}</p>
                          </div>
                          <div className="shrink-0 text-right">{stageBadge(p)}</div>
                        </div>
                        <div className="mt-2 flex items-baseline justify-between gap-3">
                          <p className="text-lg font-bold text-stone-900 dark:text-stone-100">
                            {days(p.daysPregnant)}
                            <span className="ml-1.5 text-xs font-normal text-stone-500">{monthsDays(p.daysPregnant)}</span>
                          </p>
                          <p className={`text-sm ${leftClass(p)}`}>{left(p)}</p>
                        </div>
                        <div className="mt-1.5">{bar(p)}</div>
                        <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-stone-500">
                          <span>{t("pregnancy.serviceOn", { date: f.date(p.serviceDate) })}</span>
                          <span className="font-medium text-stone-700 dark:text-stone-300">{t("pregnancy.dueOn", { date: f.date(p.expectedCalving) })}</span>
                        </div>
                        {c.status.dryOffDue && p.daysLeft >= 0 && (
                          <p className="mt-0.5 text-xs text-stone-500">{t("pregnancy.dryOffOn", { date: f.date(c.status.dryOffDue) })}</p>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>

              {/* Tablets and up: a table. */}
              <div className="hidden sm:block">
                <Table
                  head={[
                    t("pregnancy.colAnimal"),
                    t("pregnancy.colService"),
                    t("pregnancy.colDays"),
                    t("pregnancy.colStage"),
                    t("pregnancy.colDue"),
                    t("pregnancy.colLeft"),
                  ]}
                >
                  {board.map((c) => {
                    const p = c.pregnancy;
                    return (
                      <ClickRow key={c.id} href={`/dashboard/cattle/${c.id}`}>
                        <Td>
                          <Link href={`/dashboard/cattle/${c.id}`} className="font-medium text-emerald-700 hover:underline">
                            {label(c)}
                          </Link>
                          <span className="block text-xs text-stone-500">{o("cattle_category", c.category)}</span>
                        </Td>
                        <Td>{f.date(p.serviceDate)}</Td>
                        <Td className="min-w-32">
                          <span className="font-semibold text-stone-900 dark:text-stone-100">{days(p.daysPregnant)}</span>
                          <span className="block text-xs text-stone-500">{monthsDays(p.daysPregnant)}</span>
                          <div className="mt-1">{bar(p)}</div>
                        </Td>
                        <Td>{stageBadge(p)}</Td>
                        <Td>
                          {f.date(p.expectedCalving)}
                          {c.status.dryOffDue && p.daysLeft >= 0 && (
                            <span className="block text-xs text-stone-500">{t("pregnancy.dryOffOn", { date: f.date(c.status.dryOffDue) })}</span>
                          )}
                        </Td>
                        <Td className={leftClass(p)}>{left(p)}</Td>
                      </ClickRow>
                    );
                  })}
                </Table>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
