import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import { DateInput } from "@/components/date-input";
import { ButtonLink, Card, Field, Input, PageHeader, Select, Table, Td } from "@/components/ui";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { loadMilkStock } from "@/lib/milk-stock-data";
import { addMilkUse, deleteMilkEntry, measureMilk, saveMilkStart } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("mstock.title") };
}

type Entry = { id: string; entry_date: string; kind: "home" | "calf" | "waste" | "count"; litres: number; notes: string | null };

/** Milk in stock: milk used without selling, measuring it, and the starting litres. */
export default async function MilkStockPage() {
  const ctx = await requireRole(STAFF);
  const { farm, role, supabase } = ctx;
  if (!farm.has_dairy) notFound();
  const { t, f } = await getI18n();
  const stock = await loadMilkStock(ctx);
  if (stock === undefined) redirect("/dashboard/milk");
  const manager = MANAGERS.includes(role);
  const { data } = stock
    ? await supabase.from("milk_stock_entries").select("id, entry_date, kind, litres, notes").eq("farm_id", farm.id).order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(20)
    : { data: [] };
  const entries = (data ?? []) as Entry[];
  const litresField = (name: string, label: string, value?: number) => (
    <Field label={label}>
      <Input name={name} type="number" inputMode="decimal" step="0.01" min="0" defaultValue={value} required />
    </Field>
  );

  return (
    <>
      <PageHeader title={t("mstock.title")} description={t("mstock.desc")} action={<ButtonLink href="/dashboard/milk" variant="secondary">{t("common.back")}</ButtonLink>} />
      <div className="grid max-w-4xl items-start gap-6 md:grid-cols-2">
        {stock && (
          <>
            <Card title={t("mstock.useTitle")} description={t("mstock.useDesc")}>
              <ActionForm action={addMilkUse} submitLabel={t("common.save")} successHref="/dashboard/milk">
                <Field label={t("cash.what")}>
                  <Select name="kind" options={(["home", "calf", "waste"] as const).map((k) => ({ value: k, label: t(`mstock.kind.${k}`) }))} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  {litresField("litres", t("mstock.litres"))}
                  <Field label={t("common.date")}>
                    <DateInput name="entry_date" defaultValue={today()} min={stock.start} max={today()} required />
                  </Field>
                </div>
                <Field label={t("cash.note")}>
                  <Input name="notes" maxLength={500} />
                </Field>
              </ActionForm>
            </Card>
            <Card title={t("mstock.countTitle")} description={t("mstock.countDesc")}>
              <p className="mb-4 rounded-lg bg-stone-50 px-3 py-2 text-sm" data-testid="milk-now">
                {t("cash.bookNow")}: <span className="font-semibold tabular-nums">{t("common.litersShort", { n: f.number(stock.now, 2) })}</span>
              </p>
              <ActionForm action={measureMilk} submitLabel={t("cash.countButton")} successHref="/dashboard/milk">
                {litresField("measured", t("mstock.measured"))}
              </ActionForm>
            </Card>
          </>
        )}
        {manager ? (
          <Card title={t("mstock.startTitle")} description={t(stock ? "cash.startAgain" : "mstock.startDesc")}>
            <ActionForm action={saveMilkStart} submitLabel={t(stock ? "common.save" : "cash.startButton")} successHref="/dashboard/milk">
              <Field label={t("cash.startDay")}>
                <DateInput name="start_date" defaultValue={stock?.start ?? today()} max={today()} required />
              </Field>
              {litresField("litres", t("mstock.startLitres"), stock?.litres ?? 0)}
            </ActionForm>
          </Card>
        ) : (
          !stock && <p className="text-sm text-stone-600">{t("mstock.askOwner")}</p>
        )}
      </div>
      {entries.length > 0 && (
        <Card className="mt-6 max-w-4xl" title={t("mstock.entries")}>
          <Table head={[t("common.date"), t("cash.what"), t("mstock.litres"), t("common.notes"), ""]}>
            {entries.map((x) => (
              <tr key={x.id}>
                <Td>{f.date(x.entry_date)}</Td>
                <Td>{t(`mstock.kind.${x.kind}`)}</Td>
                <Td className="tabular-nums">{x.kind === "count" && x.litres > 0 ? "+" : x.kind === "count" ? "" : "−"}{f.number(Number(x.litres), 2)}</Td>
                <Td>{x.notes ?? "—"}</Td>
                <Td className="text-right">
                  {manager && <ConfirmForm action={deleteMilkEntry} fields={{ id: x.id }} confirm={t("cash.confirmDelete")} label={t("common.delete")} variant="ghost" />}
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
