import type { Metadata } from "next";
import Link from "@/components/local-link";
import { Badge, Card, EmptyState, PageHeader, Select } from "@/components/ui";
import {
  ACTIVITY_ENTITIES,
  activityCattleId,
  activityChangedFields,
  activityDay,
  activityDetails,
  activityTime,
  activityHref,
  isActivityEntity,
  type ActivityRow,
} from "@/lib/activity";
import { MANAGERS, requireRole } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("act.title") };
}

const PAGE_SIZE = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTION_TONE = { insert: "green", update: "blue", delete: "red" } as const;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

export default async function ActivityPage({ searchParams }: PageProps<"/dashboard/activity">) {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t, f, e, maybe } = await getI18n();

  const sp = await searchParams;
  const who = UUID.test(one(sp.who)) ? one(sp.who) : one(sp.who) === "system" ? "system" : "";
  const what = isActivityEntity(one(sp.what)) ? one(sp.what) : "";
  const before = Number(one(sp.before));
  const cursor = Number.isSafeInteger(before) && before > 0 ? before : null;

  let query = supabase
    .from("farm_activity")
    .select("id, user_id, entity, action, record_id, row_count, info, changed, created_at")
    .eq("farm_id", farm.id)
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (who === "system") query = query.is("user_id", null);
  else if (who) query = query.eq("user_id", who);
  if (what) query = query.eq("entity", what);
  if (cursor) query = query.lt("id", cursor);

  const [{ data, error }, { data: members }] = await Promise.all([
    query,
    supabase.from("farm_members").select("user_id").eq("farm_id", farm.id),
  ]);
  if (error) throw new Error(error.message);
  const all = (data ?? []) as ActivityRow[];
  const rows = all.slice(0, PAGE_SIZE);
  const more = all.length > PAGE_SIZE;

  // Names of the people in the log (and of current members, for the filter).
  const people = [...new Set([...(members ?? []).map((m) => m.user_id as string), ...rows.flatMap((r) => (r.user_id ? [r.user_id] : []))])];
  // Tags of the animals the rows are about (deleted animals too).
  const cattleIds = [...new Set(rows.flatMap((r) => (r.entity !== "cattle" ? [activityCattleId(r)] : [])).filter((x): x is string => !!x && UUID.test(x)))];
  const [{ data: profiles }, { data: animals }] = await Promise.all([
    people.length ? supabase.from("profiles").select("id, full_name").in("id", people) : Promise.resolve({ data: [] }),
    cattleIds.length ? supabase.from("cattle").select("id, tag_number, name").eq("farm_id", farm.id).in("id", cattleIds) : Promise.resolve({ data: [] }),
  ]);
  const nameOf = new Map((profiles ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? ""]));
  const tagOf = new Map((animals ?? []).map((c) => [c.id as string, `${c.tag_number}${c.name ? ` · ${c.name}` : ""}`]));
  const personLabel = (id: string | null) => (id ? nameOf.get(id) || t("act.someone") : t("act.system"));

  const memberIds = new Set((members ?? []).map((m) => m.user_id as string));
  const peopleOptions = [...memberIds].map((id) => ({ value: id, label: nameOf.get(id) || id.slice(0, 8) }));
  peopleOptions.sort((a, b) => a.label.localeCompare(b.label));

  const filters = { ...(who ? { who } : {}), ...(what ? { what } : {}) };
  const filtered = Object.keys(filters).length > 0;
  const olderHref = more ? `?${new URLSearchParams({ ...filters, before: String(rows[rows.length - 1].id) })}` : null;
  const newestHref = cursor ? `?${new URLSearchParams(filters)}` : null;

  // Group by the Bangladesh calendar day.
  const days: { day: string; rows: ActivityRow[] }[] = [];
  for (const r of rows) {
    const day = activityDay(r.created_at);
    const last = days[days.length - 1];
    if (last?.day === day) last.rows.push(r);
    else days.push({ day, rows: [r] });
  }

  return (
    <>
      <PageHeader title={t("act.title")} description={t("act.desc")} />

      <Card className="mb-4">
        <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Select
            name="who"
            defaultValue={who}
            aria-label={t("act.allPeople")}
            options={[{ value: "", label: t("act.allPeople") }, ...peopleOptions, { value: "system", label: t("act.system") }]}
          />
          <Select
            name="what"
            defaultValue={what}
            aria-label={t("act.allThings")}
            options={[{ value: "", label: t("act.allThings") }, ...ACTIVITY_ENTITIES.map((x) => ({ value: x, label: maybe(`act.entity.${x}`) ?? x }))]}
          />
          <div className="flex gap-2">
            <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">{t("act.filter")}</button>
            {filtered && (
              <Link href="/dashboard/activity" className="rounded-lg border border-stone-300 px-4 py-2 text-sm hover:bg-stone-50">
                {t("act.clear")}
              </Link>
            )}
          </div>
        </form>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState title={filtered || cursor ? t("act.emptyFiltered") : t("act.empty")} />
        </Card>
      ) : (
        <div className="grid gap-4" data-testid="activity-list">
          {days.map((d) => (
            <Card key={d.day} title={`${f.weekday(d.day)}, ${f.date(d.day)}`}>
              <ul className="divide-y divide-stone-100">
                {d.rows.map((r) => {
                  const href = activityHref(r);
                  const cattle = activityCattleId(r);
                  const tag = r.entity !== "cattle" && cattle ? tagOf.get(cattle) : null;
                  const details = activityDetails(r.info ?? {}).map((x) => {
                    if (x.kind === "enum") return e(x.value);
                    if (x.kind === "litres") return `${f.number(x.value, 2)} L`;
                    if (x.kind === "money") return f.money(x.value, farm.currency);
                    if (x.kind === "date") return f.date(x.value);
                    return x.value;
                  });
                  const fields = r.action === "update" ? activityChangedFields(r.changed) : [];
                  return (
                    <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0" data-activity={r.id}>
                      <span className="w-16 shrink-0 pt-0.5 text-xs tabular-nums text-stone-500">{f.time(activityTime(r.created_at))}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          <span className="font-medium text-stone-900">{personLabel(r.user_id)}</span>{" "}
                          <Badge tone={ACTION_TONE[r.action]}>{t(`act.action.${r.action}`)}</Badge>{" "}
                          <span className="text-stone-800">{maybe(`act.entity.${r.entity}`) ?? r.entity}</span>
                          {r.row_count > 1 && <span className="text-stone-500"> · {t("act.rows", { n: r.row_count })}</span>}
                        </p>
                        {(tag || details.length > 0) && (
                          <p className="mt-0.5 text-xs text-stone-600 [overflow-wrap:anywhere]">
                            {[tag, ...details].filter(Boolean).join(" · ")}
                            {r.row_count > 1 && " …"}
                          </p>
                        )}
                        {fields.length > 0 && (
                          <p className="mt-0.5 text-xs text-stone-500">
                            {t("act.changed", { fields: [...new Set(fields.map((k) => maybe(`act.field.${k}`) ?? k.replace(/_/g, " ")))].join(", ") })}
                          </p>
                        )}
                      </div>
                      {href && (
                        <Link href={href} className="shrink-0 text-sm text-emerald-700 hover:underline">
                          {t("act.open")}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}

      {(olderHref || newestHref) && (
        <div className="mt-4 flex items-center justify-between text-sm">
          {newestHref ? <Link href={newestHref} className="text-emerald-700 hover:underline">{t("act.newest")}</Link> : <span />}
          {olderHref ? <Link href={olderHref} className="text-emerald-700 hover:underline">{t("act.older")}</Link> : <span />}
        </div>
      )}
      <p className="mt-4 text-xs text-stone-500">{t("act.note")}</p>
    </>
  );
}
