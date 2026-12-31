import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import Link from "@/components/local-link";
import { requireRole, STAFF } from "@/lib/auth";
import { loadDryCows } from "@/lib/breeding-data";
import { milkingCategories } from "@/lib/cattle";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { litresBySession } from "@/lib/milk";
import { HerdSheet } from "./herd-sheet";
import { MilkSheet } from "./milk-sheet";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("milk.recordButton") };
}

export default async function NewMilkPage({ searchParams }: PageProps<"/dashboard/milk/new">) {
  const { supabase, farm } = await requireRole(STAFF);
  if (!farm.has_dairy) notFound();
  const { t, options, rows } = await getI18n();
  const sessions = options("milk_session");

  const sp = await searchParams;
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today();
  const session = sessions.find((s) => s.value === sp.session)?.value ?? sessions[0]?.value ?? "morning";

  const [cowsRes, dayRes, dry, last, lastHerd] = await Promise.all([
    supabase
      .from("cattle")
      .select("id, tag_number, name")
      .eq("farm_id", farm.id)
      .eq("status", "active")
      .in("category", milkingCategories(rows))
      .is("deleted_at", null)
      .order("tag_number"),
    supabase
      .from("milk_records")
      .select("*")
      .eq("farm_id", farm.id)
      .eq("record_date", date),
    loadDryCows({ supabase, farm }, date),
    supabase.from("milk_records").select("record_date").eq("farm_id", farm.id).order("record_date", { ascending: false }).limit(1),
    supabase.from("milk_records").select("record_date").eq("farm_id", farm.id).is("cattle_id", null).order("record_date", { ascending: false }).limit(1),
  ]);
  const dayRows = dayRes.data ?? [];
  const herdRow = dayRows.find((r) => r.session === session && r.cattle_id === null);
  const existing = new Map(dayRows.filter((r) => r.session === session && r.cattle_id !== null).map((r) => [r.cattle_id, r]));
  // Dry cows are left out, unless this milking already has litres for her (so they can be corrected).
  const milkable = cowsRes.data ?? [];
  const cows = milkable.filter((c) => !dry.has(c.id) || existing.has(c.id));
  const dryCows = milkable.filter((c) => dry.has(c.id) && !existing.has(c.id));
  const onSheet = new Set(cows.map((c) => c.id));
  const offSheet = [...existing.values()].filter((r) => !onSheet.has(r.cattle_id)).reduce((s, r) => s + Number(r.quantity_liters), 0);

  // The way this day was written; a new day opens the way the latest one was. Without cows there is only the total.
  const usual = dayRows.length ? dayRows.some((r) => r.cattle_id === null) : lastHerd.data?.[0] !== undefined && lastHerd.data[0].record_date === last.data?.[0]?.record_date;
  const whole = sp.mode === "all" || (sp.mode !== "cows" && (usual || milkable.length === 0));
  const modes = [["all", t("milk.modeHerd")], ["cows", t("milk.modeCows")]] as const;
  const sessionTotal = (s: string) => litresBySession(dayRows).find((x) => x.session === s)?.litres ?? null;
  const ofCows = (s: string) => litresBySession(dayRows.filter((r) => r.cattle_id !== null)).find((x) => x.session === s)?.litres ?? 0;

  return (
    <>
      <PageHeader
        title={t("milk.recordButton")}
        description={t(whole ? "milk.herdDesc" : "milk.sheetDesc")}
        action={<ButtonLink href="/dashboard/milk" variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-3xl">
          <nav aria-label={t("milk.howLabel")} className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            {modes.map(([mode, label]) => {
              const on = whole === (mode === "all");
              return (
                <Link key={mode} href={`/dashboard/milk/new?mode=${mode}&date=${date}`} replace scroll={false} aria-current={on ? "page" : undefined} data-testid={`mode-${mode}`} className={`flex min-h-12 items-center justify-center rounded-lg px-2 text-center text-sm font-semibold ${on ? "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-700" : "text-stone-600 hover:text-stone-900"}`}>
                  {label}
                </Link>
              );
            })}
          </nav>
          {whole ? (
            <HerdSheet
              key={date}
              date={date}
              today={today()}
              yesterday={today(-1)}
              morning={{ label: sessions.find((s) => s.value === "morning")?.label ?? "", saved: sessionTotal("morning"), cows: ofCows("morning") }}
              evening={{ label: sessions.find((s) => s.value === "evening")?.label ?? "", saved: sessionTotal("evening"), cows: ofCows("evening") }}
              other={sessionTotal("other") ?? 0}
            />
          ) : cows.length === 0 ? (
            <EmptyState title={t("milk.noCowsTitle")}>{dryCows.length ? t("milk.allDry") : t("milk.noCowsBody")}</EmptyState>
          ) : (
            <MilkSheet
              key={`${date}-${session}`}
              date={date}
              today={today()}
              session={session}
              sessions={sessions}
              cows={cows.map((c) => {
                const r = existing.get(c.id);
                return { id: c.id, tag: c.tag_number, name: c.name, litres: r?.quantity_liters ?? null, fat: r?.fat_percent ?? null };
              })}
              others={litresBySession(dayRows.filter((r) => r.session !== session))}
              offSheet={offSheet}
              herd={herdRow ? Number(herdRow.herd_total) : null}
            />
          )}
        </Card>
      {!whole && dryCows.length > 0 && (
        <p className="mt-4 max-w-3xl text-sm text-stone-500" data-testid="dry-cows">
          <span className="font-medium">{t("milk.dryCows", { n: dryCows.length })}</span> {dryCows.map((c) => (c.name ? `${c.tag_number} · ${c.name}` : c.tag_number)).join(", ")}
          <br />
          {t("milk.dryHint")}{" "}
          <Link href="/dashboard/breeding" className="text-emerald-700 hover:underline">
            {t("nav.breeding")}
          </Link>
        </p>
      )}
    </>
  );
}
