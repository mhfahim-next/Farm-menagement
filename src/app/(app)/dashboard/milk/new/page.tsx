import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { milkingCategories } from "@/lib/cattle";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { litresBySession } from "@/lib/milk";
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

  const [cowsRes, dayRes] = await Promise.all([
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
      .select("cattle_id, session, quantity_liters, fat_percent")
      .eq("farm_id", farm.id)
      .eq("record_date", date),
  ]);
  const cows = cowsRes.data ?? [];
  const dayRows = dayRes.data ?? [];
  const existing = new Map(dayRows.filter((r) => r.session === session).map((r) => [r.cattle_id, r]));
  const onSheet = new Set(cows.map((c) => c.id));
  const offSheet = [...existing.values()].filter((r) => !onSheet.has(r.cattle_id)).reduce((s, r) => s + Number(r.quantity_liters), 0);

  return (
    <>
      <PageHeader
        title={t("milk.recordButton")}
        description={t("milk.sheetDesc")}
        action={<ButtonLink href="/dashboard/milk" variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-3xl">

          {cows.length === 0 ? (
            <EmptyState title={t("milk.noCowsTitle")}>{t("milk.noCowsBody")}</EmptyState>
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
            />
          )}
        </Card>
    </>
  );
}
