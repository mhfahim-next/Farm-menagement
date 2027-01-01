import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { DateInput } from "@/components/date-input";
import { ButtonLink, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { requireRole, STAFF } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { PAY_METHODS } from "@/lib/trade";
import { paySupplier } from "../../inventory/actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("sup.pay") };
}

export default async function PaySupplierPage({ searchParams }: PageProps<"/dashboard/suppliers/pay">) {
  const { supabase, farm } = await requireRole(STAFF);
  const { t, f } = await getI18n();
  const { supplier, from } = await searchParams;
  const preset = typeof supplier === "string" ? supplier : "";
  const { data } = await supabase.from("supplier_balances").select("id, name, due, archived").eq("farm_id", farm.id).order("due", { ascending: false });
  const suppliers = ((data ?? []) as { id: string; name: string; due: number; archived: boolean }[]).filter((s) => !s.archived || s.id === preset || Number(s.due) > 0);
  const picked = suppliers.find((s) => s.id === preset);
  const back = picked && from !== "list" ? `/dashboard/suppliers/${picked.id}` : "/dashboard/suppliers";

  return (
    <>
      <PageHeader
        title={t("sup.pay")}
        description={t("sup.payDesc")}
        action={<ButtonLink href={back} variant="secondary">{t("common.back")}</ButtonLink>}
      />
      <Card className="max-w-xl">
        {suppliers.length === 0 ? (
          <EmptyState title={t("sup.empty")}>{t("sup.emptyBody")}</EmptyState>
        ) : (
          <ActionForm action={paySupplier} submitLabel={t("common.save")} successHref={back}>
            <Field label={t("sup.supplier")}>
              <Select
                name="supplier_id"
                defaultValue={picked?.id ?? ""}
                required
                options={[
                  { value: "", label: t("sup.pick") },
                  ...suppliers.map((s) => ({
                    value: s.id,
                    label: Number(s.due) > 0 ? `${s.name} · ${t("sup.owes", { amount: f.money(Number(s.due), farm.currency) })}` : s.name,
                  })),
                ]}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("finance.amountWith", { cur: farm.currency })}>
                <Input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required defaultValue={picked && Number(picked.due) > 0 ? Number(picked.due) : ""} />
              </Field>
              <Field label={t("common.date")}>
                <DateInput name="pay_date" defaultValue={today()} max={today()} required />
              </Field>
            </div>
            <Field label={t("sales.method")}>
              <Select name="method" options={PAY_METHODS.map((m) => ({ value: m, label: t(`sales.methodName.${m}`) }))} />
            </Field>
            <Field label={t("common.notes")}>
              <Input name="notes" maxLength={500} />
            </Field>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
