import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmForm } from "@/components/confirm-form";
import { DateInput } from "@/components/date-input";
import { ButtonLink, Card, Field, Input, PageHeader, Table, Td } from "@/components/ui";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { loadMilkStock } from "@/lib/milk-stock-data";
import { addMilkUse, deleteMilkEntry, measureMilk, saveMilkStart } from "./actions";
import { MeasureField } from "./measure-field";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("mstock.title") };
}

type Entry = { id: string; entry_date: string; kind: "home" | "calf" | "waste" | "count"; litres: number; notes: string | null };

/** Milk in stock, one job at a time: milk used without selling (?do=use), measuring it (count) or the starting litres (start). */
export default async function MilkStockPage({ searchParams }: PageProps<"/dashboard/milk/stock">) {
  const ctx = await requireRole(STAFF);
  const { farm, role, supabase } = ctx;
  if (!farm.has_dairy) notFound();
  const { t, f } = await getI18n();
  const [stock, { do: job }] = await Promise.all([loadMilkStock(ctx), searchParams]);
  if (stock === undefined) redirect("/dashboard/milk");
  const manager = MANAGERS.includes(role);
  const show = !stock || (job === "start" && manager) ? "start" : job === "count" ? "count" : "use";
  const { data } = show === "use"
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
      <PageHeader
        title={t(show === "start" ? "mstock.startTitle" : show === "count" ? "mstock.countTitle" : "mstock.useTitle")}
        description={t(show === "start" ? (stock ? "cash.startAgain" : "mstock.startDesc") : show === "count" ? "mstock.countDesc" : "mstock.useDesc")}
        action={<ButtonLink href="/dashboard/milk" variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-xl">
        {stock && show === "use" && (
          <ActionForm action={addMilkUse} submitLabel={t("common.save")} successHref="/dashboard/milk">
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("mstock.useWhere")}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["home", "calf", "waste"] as const).map((k) => (
                  <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
                    <input type="radio" name="kind" value={k} defaultChecked={k === "home"} className="size-4 shrink-0 accent-emerald-700" />
                    {t(`mstock.kind.${k}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              {litresField("litres", t("mstock.litres"))}
              <Field label={t("common.date")}>
                <DateInput name="entry_date" defaultValue={today()} min={stock.start} max={today()} required />
              </Field>
            </div>
            <Field label={t("cash.note")}>
              <Input name="notes" maxLength={500} />
            </Field>
          </ActionForm>
        )}
        {stock && show === "count" && (
          <>
            <p className="mb-4 rounded-lg bg-stone-50 px-3 py-2 text-sm" data-testid="milk-now">
              {t("cash.bookNow")}: <span className="font-semibold tabular-nums">{t("common.litersShort", { n: f.number(stock.now, 2) })}</span>
            </p>
            <ActionForm action={measureMilk} submitLabel={t("cash.countButton")} successHref="/dashboard/milk">
              <MeasureField now={stock.now} />
            </ActionForm>
          </>
        )}
        {show === "start" &&
          (manager ? (
            <ActionForm action={saveMilkStart} submitLabel={t(stock ? "common.save" : "cash.startButton")} successHref="/dashboard/milk">
              <Field label={t("cash.startDay")}>
                <DateInput name="start_date" defaultValue={stock?.start ?? today()} max={today()} required />
              </Field>
              {litresField("litres", t("mstock.startLitres"), stock?.litres ?? 0)}
              <p className="text-sm text-stone-600">{t("mstock.startNote")}</p>
            </ActionForm>
          ) : (
            <p className="text-sm text-stone-600">{t("mstock.askOwner")}</p>
          ))}
      </Card>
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
