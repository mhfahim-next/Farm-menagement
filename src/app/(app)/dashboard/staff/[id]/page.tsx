import type { Metadata } from "next";
import Link from "@/components/local-link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ClickRow } from "@/components/click-row";
import { ConfirmForm } from "@/components/confirm-form";
import { Badge, ButtonLink, Card, EmptyState, Field, Input, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { MANAGERS, requireRole } from "@/lib/auth";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { daysInMonth, isMonth } from "@/lib/staff";
import { loadStaffLedgers } from "@/lib/staff-ledger-data";
import { deleteStaff, deleteStaffPayment, updateStaff } from "../actions";
import { BalanceBadge } from "../balance-badge";
import { PaymentForm } from "./payment-form";
import { moduleChoices } from "../module-choices";
import { DateInput } from "@/components/date-input";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("staff.detailMeta") };
}

export default async function StaffDetailPage({ params, searchParams }: PageProps<"/dashboard/staff/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t, f, o, options } = await getI18n();

  const month = isMonth(sp.month) ? sp.month : today().slice(0, 7);
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;

  const [staffRes, attRes, payRes] = await Promise.all([
    supabase.from("staff").select("*").eq("id", id).eq("farm_id", farm.id).maybeSingle(),
    supabase.from("staff_attendance").select("*").eq("staff_id", id).gte("att_date", `${month}-01`).lte("att_date", last).order("att_date", { ascending: false }),
    supabase.from("staff_payments").select("*").eq("staff_id", id).order("paid_on", { ascending: false }).order("created_at", { ascending: false }).limit(60),
  ]);
  const s = staffRes.data;
  if (!s) notFound();
  // Only exceptions are stored; "present" days are not listed (they are the default).
  const attendance = (attRes.data ?? []).filter((a) => a.status !== "present");
  const payments = payRes.data ?? [];
  const ledger = (await loadStaffLedgers(supabase, farm.id, [s], today())).get(s.id)!;
  const balance = ledger.balance;
  const opening = ledger.opening;
  const monthName = (m: string) => f.month(m);
  const money = (n: number) => f.money(n, farm.currency);
  const modules = moduleChoices(t, farm);

  return (
    <>
      <PageHeader
        title={s.name}
        description={[s.position ? o("staff_position", s.position) : null, s.phone, t(`staff.module.${s.module as "dairy" | "layer" | "both"}`)].filter(Boolean).join(" · ")}
        action={<ButtonLink href="/dashboard/staff" variant="secondary">{t("common.back")}</ButtonLink>}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <p className="text-sm text-stone-500">{t("staff.nowStanding")}</p>
          <p
            data-testid="staff-balance"
            className={
              "mt-1 text-3xl font-bold tabular-nums " +
              (balance > 0 ? "text-red-600" : balance < 0 ? "text-amber-600" : "text-emerald-700")
            }
          >
            {balance > 0
              ? t("staff.dueAmount", { amount: money(balance) })
              : balance < 0
                ? t("staff.advanceAmount", { amount: money(-balance) })
                : t("staff.settled")}
          </p>
          <p className="mt-1 text-sm text-stone-600">
            {balance > 0 ? t("staff.dueExplain", { name: s.name }) : balance < 0 ? t("staff.advanceExplain", { name: s.name }) : t("staff.settledExplain")}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-stone-500">{t("staff.monthlySalaryShort")}</dt>
              <dd className="font-medium tabular-nums">{money(Number(s.monthly_salary))}</dd>
            </div>
            <div>
              <dt className="text-stone-500">{t("staff.countedFrom")}</dt>
              <dd className="font-medium">{monthName(ledger.start)}</dd>
            </div>
            {s.left_date && (
              <div>
                <dt className="text-stone-500">{t("staff.leftOn")}</dt>
                <dd className="font-medium">{f.date(s.left_date)}</dd>
              </div>
            )}
          </dl>
          {ledger.months.some((m) => m.current) && <p className="mt-3 text-xs text-stone-500">{t("staff.currentMonthNote")}</p>}
        </Card>

        <Card title={t("staff.addPayment")}>
          <PaymentForm staffId={s.id} defaultAmount={Math.max(0, balance)} month={today().slice(0, 7)} today={today()} />
        </Card>
      </div>

      <Card className="mt-6" title={t("staff.ledgerTitle")} description={t("staff.ledgerDesc")}>
        <Table head={[t("staff.month"), t("staff.colEarned"), t("staff.colGiven"), t("staff.colMonthEnd")]}>
          {[...ledger.months].reverse().map((m) => (
            <ClickRow key={m.month} href={`?month=${m.month}`}>
              <Td>
                <span className="font-medium text-stone-900">{monthName(m.month)}</span>
                {m.current && <span className="ml-1 text-xs text-stone-500">({t("staff.running")})</span>}
                {(m.absent > 0 || m.halfDays > 0) && (
                  <span className="block text-xs text-stone-500">
                    {t("staff.absentLine", { absent: f.number(m.absent), half: f.number(m.halfDays), amount: money(m.deduction) })}
                  </span>
                )}
                {m.bonus > 0 && <span className="block text-xs text-sky-700">{t("staff.bonusHint", { amount: money(m.bonus) })}</span>}
                {/* On a phone the table scrolls sideways; keep the month-end figure in sight. */}
                <span className="mt-1 block sm:hidden">
                  <BalanceBadge balance={m.closing} money={money} t={t} />
                </span>
              </Td>
              <Td className="tabular-nums">{money(m.earned)}</Td>
              <Td className="tabular-nums">{money(m.paid)}</Td>
              <Td>
                <BalanceBadge balance={m.closing} money={money} t={t} />
              </Td>
            </ClickRow>
          ))}
          <tr>
            <Td>
              <span className="font-medium text-stone-900">{t("staff.openingRow")}</span>
              <span className="block text-xs text-stone-500">{t("staff.openingRowHint")}</span>
              <span className="mt-1 block sm:hidden">
                <BalanceBadge balance={opening} money={money} t={t} />
              </span>
            </Td>
            <Td>—</Td>
            <Td>—</Td>
            <Td>
              <BalanceBadge balance={opening} money={money} t={t} />
            </Td>
          </tr>
        </Table>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="grid content-start gap-6">
          <Card title={t("staff.paymentsTitle")} description={t("staff.paymentsDesc")}>
            {payments.length === 0 ? (
              <EmptyState title={t("staff.noPayments")} />
            ) : (
              <Table head={[t("staff.colPaidOn"), t("staff.colForMonth"), t("staff.colType"), t("staff.colAmount"), ""]}>
                {payments.map((x) => (
                  <tr key={x.id}>
                    <Td>{f.date(x.paid_on)}</Td>
                    <Td>
                      <Link href={`?month=${x.pay_month.slice(0, 7)}`} className="text-emerald-700 hover:underline">
                        {x.pay_month.slice(0, 7)}
                      </Link>
                    </Td>
                    <Td>
                      <Badge tone={x.pay_type === "salary" ? "green" : x.pay_type === "advance" ? "amber" : "blue"}>{o("staff_pay_type", x.pay_type)}</Badge>
                      {x.note && <span className="block text-xs text-stone-500">{x.note}</span>}
                    </Td>
                    <Td className="tabular-nums">{money(Number(x.amount))}</Td>
                    <Td className="text-right">
                      <ConfirmForm action={deleteStaffPayment} fields={{ id: x.id }} label={t("common.delete")} confirm={t("staff.confirmDeletePayment")} />
                    </Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <Card title={t("staff.attendanceTitle")} description={t("staff.attendanceDescMonth", { month: monthName(month) })}>
            {attendance.length === 0 ? (
              <EmptyState title={t("staff.noAttendance")}>{t("staff.noAttendanceBody")}</EmptyState>
            ) : (
              <Table head={[t("common.date"), t("staff.colStatus"), t("common.notes")]}>
                {attendance.map((a) => (
                  <ClickRow key={a.id} href={`/dashboard/staff/attendance?date=${a.att_date}`}>
                    <Td>{f.date(a.att_date)}</Td>
                    <Td>
                      <Badge tone={a.status === "present" ? "green" : a.status === "absent" ? "red" : "amber"}>{o("attendance_status", a.status)}</Badge>
                    </Td>
                    <Td>{a.note ?? "—"}</Td>
                  </ClickRow>
                ))}
              </Table>
            )}
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card title={t("staff.editTitle")}>
            <ActionForm action={updateStaff} submitLabel={t("cattle.saveChanges")}>
              <input type="hidden" name="id" value={s.id} />
              <Field label={t("common.name")}>
                <Input name="name" defaultValue={s.name} required />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("staff.phone")}>
                  <Input name="phone" type="tel" defaultValue={s.phone ?? ""} />
                </Field>
                <Field label={t("staff.position")}>
                  <Select name="position" defaultValue={s.position ?? ""} options={[{ value: "", label: "—" }, ...options("staff_position", s.position)]} />
                </Field>
                <Field label={t("staff.worksOn")}>
                  <Select name="module" defaultValue={s.module} options={modules.some((m) => m.value === s.module) ? modules : [...modules, { value: s.module, label: t(`staff.module.${s.module as "dairy" | "layer" | "both"}`) }]} />
                </Field>
                <Field label={t("staff.salary", { cur: farm.currency })}>
                  <Input name="monthly_salary" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={s.monthly_salary} required />
                </Field>
              </div>
              {s.salary_history !== undefined && (
                <div className="grid gap-1.5">
                  <p className="text-xs text-stone-500">{t("staff.raiseHint")}</p>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="salary_all_months" className="mt-0.5 accent-emerald-700" />
                    {t("staff.salaryAllMonths")}
                  </label>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={s.active} className="accent-emerald-700" />
                {t("staff.activeLabel")}
              </label>
              <Field label={t("staff.leftOn")} hint={t("staff.leftOnHint")}>
                <DateInput name="left_date" defaultValue={s.left_date ?? ""} max={today()} />
              </Field>
              <fieldset className="grid gap-3 rounded-lg border border-stone-200 p-3">
                <legend className="px-1 text-sm font-medium text-stone-700">{t("staff.startTitle")}</legend>
                <p className="text-xs text-stone-500">{t("staff.startHint")}</p>
                <Field label={t("staff.countedFrom")}>
                  <Input name="ledger_start" type="month" defaultValue={s.ledger_start?.slice(0, 7) ?? ledger.start} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("staff.openingKind")}>
                    <Select
                      name="opening_kind"
                      defaultValue={opening > 0 ? "due" : opening < 0 ? "advance" : "none"}
                      options={[
                        { value: "none", label: t("staff.openingNone") },
                        { value: "due", label: t("staff.openingDue") },
                        { value: "advance", label: t("staff.openingAdvance") },
                      ]}
                    />
                  </Field>
                  <Field label={t("staff.colAmount")}>
                    <Input name="opening_amount" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={opening ? String(Math.abs(opening)) : ""} />
                  </Field>
                </div>
              </fieldset>
              <Field label={t("common.notes")}>
                <Textarea name="notes" rows={2} defaultValue={s.notes ?? ""} />
              </Field>
            </ActionForm>
          </Card>

          <Card title={t("staff.deleteTitle")}>
            {payments.length === 0 ? (
              <>
                <p className="mb-3 text-sm text-stone-600">{t("staff.deleteHint")}</p>
                <ConfirmForm
                  action={deleteStaff}
                  fields={{ id: s.id }}
                  label={t("staff.deleteButton")}
                  confirm={t("staff.confirmDelete", { name: s.name })}
                  variant="danger"
                  successHref="/dashboard/staff"
                />
              </>
            ) : (
              <p className="text-sm text-stone-600">{t("staff.deleteHasPayments")}</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
