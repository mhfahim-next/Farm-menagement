import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { Badge, ButtonLink, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { bytesOf, cycleStart, cycleUsage, LIMITS, usageLevel, type UsageKey, type UsagePlan } from "@/lib/supabase-usage";
import { saveUsageSettings } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("ausage.title") };
}

type Size = { day: string; db: number; files: number };
type Usage = {
  settings: { plan: UsagePlan; cycle_day: number; org_slug: string | null };
  now: Size;
  before: Size | null;
  tables: { name: string; bytes: number }[];
  folders: { name: string; bytes: number; files: number }[];
};

const LOOK = {
  ok: { tone: "green", bar: "bg-emerald-600" },
  warn: { tone: "amber", bar: "bg-amber-500" },
  over: { tone: "red", bar: "bg-red-600" },
} as const;

/** How much of Supabase's limits the project uses. Sizes come from the database, traffic and users from Supabase's own API. */
export default async function AdminUsagePage() {
  const { supabase } = await requireSuperAdmin();
  const { t, f, maybe } = await getI18n();
  const { data, error } = await supabase.rpc("admin_supabase_usage");
  if (error && error.code !== "PGRST202") throw new Error(error.message);
  if (!data) {
    return (
      <>
        <PageHeader title={t("ausage.title")} description={t("ausage.desc")} />
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-amber-900" data-testid="usage-not-ready">{t("ausage.notReady")}</p>
      </>
    );
  }
  const u = data as Usage;
  const now = new Date();
  const from = cycleStart(now, u.settings.cycle_day);
  const token = process.env.SUPABASE_USAGE_TOKEN?.trim();
  const cycle = await cycleUsage({ token, org: u.settings.org_slug, from, now });

  const size = (n: number) => {
    const { value, digits, unit } = bytesOf(n);
    return `${f.number(value, digits)} ${unit}`;
  };
  const shown = (key: UsageKey, n: number) => (key === "users" ? f.number(n) : size(n));
  const grew = (key: "db" | "files") => {
    if (!u.before) return null;
    const change = u.now[key] - u.before[key];
    return t("ausage.grew", { date: f.date(u.before.day), change: `${change < 0 ? "−" : "+"}${size(Math.abs(change))}` });
  };
  const inCycle = t("ausage.cycle", { date: f.date(from) });
  const meters: { key: UsageKey; used: number | null; hint: string | null }[] = [
    { key: "db", used: u.now.db, hint: grew("db") },
    { key: "files", used: u.now.files, hint: grew("files") },
    ...(["egress", "cached", "users"] as const).map((key) => ("error" in cycle ? { key, used: null, hint: t(`ausage.err.${cycle.error}`) } : { key, used: cycle[key], hint: inCycle })),
  ];
  const known = meters.flatMap((m) => (m.used === null ? [] : [{ ...m, used: m.used, ...usageLevel(m.used, LIMITS[u.settings.plan][m.key]) }]));
  const pct = (n: number) => f.number(n, n < 10 ? 1 : 0);
  const line = "flex items-baseline justify-between gap-3 border-t border-stone-200 py-2 text-sm first:border-t-0";

  return (
    <>
      <PageHeader title={t("ausage.title")} description={t("ausage.desc")} action={<ButtonLink href="/admin/usage" variant="secondary">↻ {t("ausage.refresh")}</ButtonLink>} />

      {known.filter((m) => m.level !== "ok").map((m) => (
        <p key={m.key} role="alert" data-testid={`usage-alert-${m.key}`} className={`mb-3 rounded-xl px-4 py-3 font-medium ${m.level === "over" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`}>
          ⚠️ {t(m.level === "over" ? "ausage.alertOver" : "ausage.alertWarn", { what: t(`ausage.${m.key}`), pct: pct(m.pct) })}
        </p>
      ))}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {meters.map(({ key, hint }) => {
          const m = known.find((x) => x.key === key);
          return (
            <section key={key} data-testid={`usage-${key}`} className="rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-stone-900">{t(`ausage.${key}`)}</h2>
                {m && <span className="shrink-0 whitespace-nowrap"><Badge tone={LOOK[m.level].tone}>{t(`ausage.${m.level}`)}</Badge></span>}
              </div>
              {m ? (
                <>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-stone-900">
                    {shown(key, m.used)} <span className="text-sm font-normal text-stone-500">{t("ausage.of", { limit: shown(key, LIMITS[u.settings.plan][key]) })}</span>
                  </p>
                  <div aria-hidden className="my-2 h-2 overflow-hidden rounded-full bg-stone-200">
                    <div className={`h-full rounded-full ${LOOK[m.level].bar}`} style={{ width: `${Math.min(100, Math.max(m.used > 0 ? 1 : 0, m.pct))}%` }} />
                  </div>
                  <p className="text-sm text-stone-600">{t("ausage.used", { pct: pct(m.pct) })}</p>
                </>
              ) : (
                <p className="mt-2 text-stone-500">{t("ausage.unknown")}</p>
              )}
              {hint && <p className="mt-1 text-sm text-stone-500">{hint}</p>}
              {!m && u.settings.org_slug && (
                <a href={`https://supabase.com/dashboard/org/${u.settings.org_slug}/usage`} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-9 items-center text-sm font-semibold text-emerald-700 hover:underline">
                  {t("ausage.seeThere")} ↗
                </a>
              )}
            </section>
          );
        })}
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <Card title={t("ausage.tables")}>
          <ul data-testid="usage-tables">
            {u.tables.map((x) => (
              <li key={x.name} className={line}>
                <span className="break-words text-stone-700">{maybe(`act.entity.${x.name}`) ?? maybe(`ausage.table.${x.name}`) ?? <code className="text-xs">{x.name}</code>}</span>
                <span className="whitespace-nowrap font-medium tabular-nums">{size(x.bytes)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t("ausage.folders")}>
          <ul data-testid="usage-folders">
            {u.folders.map((x) => (
              <li key={x.name} className={line}>
                <span className="text-stone-700">
                  {maybe(`ausage.folder.${x.name}`) ?? x.name} <span className="text-stone-500">· {t("ausage.fileCount", { n: x.files })}</span>
                </span>
                <span className="whitespace-nowrap font-medium tabular-nums">{size(x.bytes)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t("ausage.settings")}>
          <ActionForm action={saveUsageSettings} submitLabel={t("ausage.save")}>
            <Field label={t("ausage.plan")}>
              <Select name="plan" defaultValue={u.settings.plan} options={[{ value: "free", label: "Free" }, { value: "pro", label: "Pro" }]} />
            </Field>
            <Field label={t("ausage.cycleDay")} hint={t("ausage.cycleDayHint")}>
              <Input name="cycle_day" type="number" min={1} max={31} step={1} required defaultValue={u.settings.cycle_day} />
            </Field>
            <Field label={t("ausage.org")} hint={t("ausage.orgHint")}>
              <Input name="org_slug" maxLength={64} autoComplete="off" autoCapitalize="none" spellCheck={false} defaultValue={u.settings.org_slug ?? ""} />
            </Field>
          </ActionForm>
        </Card>
        {"error" in cycle && cycle.error !== "notOpen" && (
          <Card title={t("ausage.tokenTitle")}>
            <ol className="grid list-decimal gap-2 pl-5 text-sm text-stone-700" data-testid="usage-steps">
              {(["token1", "token2", "token3", "token4"] as const).map((k) => (
                <li key={k}>{t(`ausage.${k}`)}</li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </>
  );
}
