import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, EmptyState, Field, Input, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { DIVISIONS, isLeadStatus, LEAD_FARM_TYPES, LEAD_STATUSES, LEAD_TONE, telHref, type LeadStatus } from "@/lib/leads";
import { importLeads, updateLead } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("lead.title") };
}

const PAGE_SIZE = 50;

type LeadRow = {
  id: number;
  name: string;
  farm_type: string;
  district: string | null;
  division: string | null;
  phone: string | null;
  operator: string | null;
  whatsapp_url: string | null;
  website: string | null;
  maps_url: string | null;
  address: string | null;
  google_category: string | null;
  status: LeadStatus;
  notes: string | null;
  last_contacted_at: string | null;
};

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
// Characters that would break the PostgREST filter text (or act as wildcards) are dropped.
const searchText = (v: string) => v.replace(/[,()%*\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export default async function AdminLeadsPage({ searchParams }: PageProps<"/admin/leads">) {
  const { supabase } = await requireSuperAdmin();
  const { t, f } = await getI18n();

  const sp = await searchParams;
  const q = searchText(one(sp.q));
  const division = (DIVISIONS as readonly string[]).includes(one(sp.division)) ? one(sp.division) : "";
  const type = (LEAD_FARM_TYPES as readonly string[]).includes(one(sp.type)) ? one(sp.type) : "";
  const status = isLeadStatus(one(sp.status)) ? one(sp.status) : "";
  const onlyPhone = one(sp.phone) === "1";
  const page = Math.max(1, Number(one(sp.page)) || 1);

  let query = supabase
    .from("farm_leads")
    .select("id, name, farm_type, district, division, phone, operator, whatsapp_url, website, maps_url, address, google_category, status, notes, last_contacted_at", {
      count: "exact",
    });
  if (q) query = query.or(["name", "district", "phone", "address"].map((c) => `${c}.ilike.*${q}*`).join(","));
  if (division) query = query.eq("division", division);
  if (type) query = query.eq("farm_type", type);
  if (status) query = query.eq("status", status);
  if (onlyPhone) query = query.not("phone", "is", null);

  const [{ data, count, error }, { data: counts }] = await Promise.all([
    query
      .order("name")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.rpc("admin_lead_counts"),
  ]);
  if (error) throw new Error(error.message);
  const leads = (data ?? []) as LeadRow[];
  const matched = count ?? 0;
  const byStatus = new Map<string, number>();
  let total = 0;
  for (const c of (counts ?? []) as { status: string; farms: number }[]) {
    byStatus.set(c.status, (byStatus.get(c.status) ?? 0) + Number(c.farms));
    total += Number(c.farms);
  }
  const lastPage = Math.max(1, Math.ceil(matched / PAGE_SIZE));
  const filters = { ...(q ? { q } : {}), ...(division ? { division } : {}), ...(type ? { type } : {}), ...(status ? { status } : {}), ...(onlyPhone ? { phone: "1" } : {}) };
  const href = (extra: Record<string, string>) => `?${new URLSearchParams({ ...filters, ...extra })}`;
  const statusHref = (s: string) => {
    const { status: _drop, ...rest } = filters;
    void _drop;
    return `?${new URLSearchParams(s ? { ...rest, status: s } : rest)}`;
  };
  const filtered = Object.keys(filters).length > 0;

  return (
    <>
      <PageHeader title={t("lead.title")} description={`${t("lead.desc")} ${t("lead.total", { n: total })}`} />

      {total > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" data-testid="lead-status-counts">
          {LEAD_STATUSES.map((s) => (
            <Link
              key={s}
              href={statusHref(status === s ? "" : s)}
              className={`rounded-full border px-3 py-1 text-sm ${status === s ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}
            >
              {t(`lead.status.${s}`)} <span className="tabular-nums text-stone-500">{f.number(byStatus.get(s) ?? 0)}</span>
            </Link>
          ))}
        </div>
      )}

      <Card className="mb-6">
        <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <Input name="q" defaultValue={q} placeholder={t("lead.search")} aria-label={t("lead.search")} />
          <Select
            name="division"
            defaultValue={division}
            aria-label={t("lead.allDivisions")}
            options={[{ value: "", label: t("lead.allDivisions") }, ...DIVISIONS.map((d) => ({ value: d, label: d }))]}
          />
          <Select
            name="type"
            defaultValue={type}
            aria-label={t("lead.allTypes")}
            options={[{ value: "", label: t("lead.allTypes") }, ...LEAD_FARM_TYPES.map((d) => ({ value: d, label: d }))]}
          />
          <Select
            name="status"
            defaultValue={status}
            aria-label={t("lead.allStatuses")}
            options={[{ value: "", label: t("lead.allStatuses") }, ...LEAD_STATUSES.map((s) => ({ value: s, label: t(`lead.status.${s}`) }))]}
          />
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 whitespace-nowrap text-sm">
              <input type="checkbox" name="phone" value="1" defaultChecked={onlyPhone} className="h-4 w-4 accent-emerald-700" />
              {t("lead.onlyPhone")}
            </label>
          </div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
            <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">{t("lead.filter")}</button>
            {filtered && (
              <Link href="/admin/leads" className="rounded-lg border border-stone-300 px-4 py-2 text-sm hover:bg-stone-50">
                {t("lead.clear")}
              </Link>
            )}
            {filtered && <span className="self-center text-sm text-stone-500">{t("lead.shown", { n: matched })}</span>}
          </div>
        </form>

        {leads.length === 0 ? (
          <EmptyState title={total === 0 ? t("lead.emptyAll") : t("lead.empty")} />
        ) : (
          <Table head={[t("lead.col.farm"), t("lead.col.place"), t("lead.col.contact"), t("lead.col.status")]}>
            {leads.map((l) => {
              const tel = telHref(l.phone);
              return (
                <tr key={l.id} data-lead={l.id}>
                  <Td>
                    <span className="block font-medium text-stone-900">{l.name}</span>
                    <span className="block text-xs text-stone-500">
                      {l.farm_type}
                      {l.google_category ? ` · ${l.google_category}` : ""}
                    </span>
                    {l.address && <span className="mt-0.5 block max-w-xs truncate text-xs text-stone-400" title={l.address}>{l.address}</span>}
                  </Td>
                  <Td>
                    <span className="block">{l.district ?? "—"}</span>
                    <span className="block text-xs text-stone-500">{l.division ?? ""}</span>
                  </Td>
                  <Td>
                    {l.phone ? (
                      <span className="block whitespace-nowrap font-mono text-sm">
                        {l.phone}
                        {l.operator && <span className="ml-1 font-sans text-xs text-stone-500">{l.operator}</span>}
                      </span>
                    ) : (
                      <span className="block text-xs text-stone-400">{t("lead.noPhone")}</span>
                    )}
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                      {tel && l.status !== "do_not_contact" && (
                        <a href={tel} className="font-medium text-emerald-700 hover:underline">
                          📞 {t("lead.call")}
                        </a>
                      )}
                      {l.whatsapp_url && l.status !== "do_not_contact" && (
                        <a href={l.whatsapp_url} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-700 hover:underline">
                          {t("lead.whatsapp")}
                        </a>
                      )}
                      {l.maps_url && (
                        <a href={l.maps_url} target="_blank" rel="noopener noreferrer" className="text-stone-600 hover:underline">
                          {t("lead.map")}
                        </a>
                      )}
                      {l.website && (
                        <a href={l.website} target="_blank" rel="noopener noreferrer nofollow" className="text-stone-600 hover:underline">
                          {t("lead.site")}
                        </a>
                      )}
                    </span>
                  </Td>
                  <Td className="min-w-56">
                    <Badge tone={LEAD_TONE[l.status]}>{t(`lead.status.${l.status}`)}</Badge>
                    {l.last_contacted_at && <span className="mt-1 block text-xs text-stone-500">{t("lead.lastContacted", { date: f.date(l.last_contacted_at) })}</span>}
                    {l.notes && <span className="mt-1 block max-w-xs whitespace-pre-line text-xs text-stone-600">{l.notes}</span>}
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-sm font-medium text-emerald-700">{t("lead.update")}</summary>
                      <div className="mt-2">
                        <ActionForm action={updateLead} submitLabel={t("lead.update")} submitVariant="secondary" className="grid gap-2">
                          <input type="hidden" name="id" value={l.id} />
                          <Select
                            name="status"
                            defaultValue={l.status}
                            aria-label={t("lead.col.status")}
                            options={LEAD_STATUSES.map((s) => ({ value: s, label: t(`lead.status.${s}`) }))}
                          />
                          <Textarea name="notes" defaultValue={l.notes ?? ""} rows={2} maxLength={2000} placeholder={t("lead.notesHint")} aria-label={t("lead.notes")} />
                          <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" name="contacted" defaultChecked className="h-4 w-4 accent-emerald-700" />
                            {t("lead.contactedNow")}
                          </label>
                        </ActionForm>
                      </div>
                    </details>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}

        {lastPage > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={href({ page: String(page - 1) })} className="text-emerald-700 hover:underline">{t("admin.prev")}</Link> : <span />}
            <span className="text-stone-500">{f.number(page)} / {f.number(lastPage)}</span>
            {page < lastPage ? <Link href={href({ page: String(page + 1) })} className="text-emerald-700 hover:underline">{t("admin.next")}</Link> : <span />}
          </div>
        )}
        <p className="mt-4 text-xs text-stone-500">{t("lead.dncNote")}</p>
      </Card>

      <Card title={t("lead.importTitle")} description={t("lead.importDesc")}>
        <ActionForm action={importLeads} submitLabel={t("lead.importButton")} className="grid gap-3">
          <Field label={t("lead.importFile")}>
            <input type="file" name="file" accept=".csv,text/csv" required className="block text-sm" data-testid="lead-import-file" />
          </Field>
        </ActionForm>
      </Card>
    </>
  );
}
