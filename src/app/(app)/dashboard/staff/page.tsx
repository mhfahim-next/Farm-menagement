import type { Metadata } from "next";
import { ClickRow } from "@/components/click-row";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, Table, Td } from "@/components/ui";
import { MANAGERS, requireRole } from "@/lib/auth";
import { addDays } from "@/lib/breeding";
import { today } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { isMonth, type AttendanceStatus } from "@/lib/staff";
import { loadStaffLedgers } from "@/lib/staff-ledger-data";
import { BalanceBadge } from "./balance-badge";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("staff.meta") };
}

export default async function StaffPage() {
  const { supabase, farm } = await requireRole(MANAGERS);
  const { t, f, o } = await getI18n();
  const month = today().slice(0, 7);
  if (!isMonth(month)) throw new Error("bad month");

  const [staffRes, paidRes, todayRes] = await Promise.all([
    supabase.from("staff").select("*").eq("farm_id", farm.id).order("active", { ascending: false }).order("name"),
    // Money handed out this calendar month, whatever month it was for.
    supabase.from("staff_payments").select("amount").eq("farm_id", farm.id).gte("paid_on", `${month}-01`).lt("paid_on", `${addDays(`${month}-01`, 32).slice(0, 7)}-01`),
    supabase.from("staff_attendance").select("staff_id, status").eq("farm_id", farm.id).eq("att_date", today()),
  ]);
  const staff = staffRes.data ?? [];
  const todayStatus = new Map((todayRes.data ?? []).map((a) => [a.staff_id, a.status as AttendanceStatus]));
  const ledgers = await loadStaffLedgers(supabase, farm.id, staff, today());

  const rows = staff.map((s) => ({ s, balance: ledgers.get(s.id)?.balance ?? 0 }));
  const active = rows.filter((r) => r.s.active);
  const money = (n: number) => f.money(n, farm.currency);
  // Everyone counts here, also workers who left with money still owed either way.
  const totalDue = rows.reduce((sum, r) => sum + Math.max(0, r.balance), 0);
  const totalAdvance = rows.reduce((sum, r) => sum + Math.max(0, -r.balance), 0);
  const paidThisMonth = (paidRes.data ?? []).reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <>
      <PageHeader
        title={t("staff.title")}
        description={t("staff.desc")}
        action={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/staff/attendance" variant="secondary">{t("staff.attendanceButton")}</ButtonLink>
            <ButtonLink href="/dashboard/staff/new">+ {t("staff.addTitle")}</ButtonLink>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label={t("staff.totalDue")} value={money(totalDue)} tone={totalDue > 0 ? "bad" : "good"} hint={t("staff.totalDueHint")} />
        <StatCard label={t("staff.totalAdvance")} value={money(totalAdvance)} tone={totalAdvance > 0 ? "warn" : "default"} hint={t("staff.totalAdvanceHint")} />
        <StatCard label={t("staff.paidThisMonth")} value={money(paidThisMonth)} />
        <StatCard
          label={t("staff.activeCount")}
          value={f.number(active.length)}
          hint={t("staff.monthlyBillHint", { amount: money(active.reduce((sum, r) => sum + Number(r.s.monthly_salary), 0)) })}
        />
      </div>

      <Card className="mt-6" title={t("staff.listTitle")} description={t("staff.balanceNote")}>
        {rows.length === 0 ? (
          <EmptyState title={t("staff.emptyTitle")}>{t("staff.emptyBody")}</EmptyState>
        ) : (
          <Table head={[t("staff.colName"), t("staff.colModule"), t("staff.colSalary"), t("staff.colToday"), t("staff.colBalance")]}>
            {rows.map(({ s, balance }) => {
              const st = todayStatus.get(s.id);
              return (
                <ClickRow key={s.id} href={`/dashboard/staff/${s.id}`}>
                  <Td>
                    <span className="font-medium text-stone-900">{s.name}</span>
                    <span className="block text-xs text-stone-500">
                      {[s.position ? o("staff_position", s.position) : null, s.phone].filter(Boolean).join(" · ") || "—"}
                    </span>
                    {!s.active && <Badge tone="default">{t("staff.inactive")}</Badge>}
                    {/* On a phone the table scrolls sideways; keep the balance in sight. */}
                    <span className="mt-1 block sm:hidden">
                      <BalanceBadge balance={balance} money={money} t={t} />
                    </span>
                  </Td>
                  <Td>{t(`staff.module.${s.module as "dairy" | "layer" | "both"}`)}</Td>
                  <Td className="tabular-nums">{money(Number(s.monthly_salary))}</Td>
                  <Td>
                    {st && st !== "present" ? (
                      <Badge tone={st === "absent" ? "red" : "amber"}>{o("attendance_status", st)}</Badge>
                    ) : s.active && s.join_date <= today() ? (
                      <Badge tone="green">{o("attendance_status", "present")}</Badge>
                    ) : (
                      <span className="text-xs text-stone-400">—</span>
                    )}
                  </Td>
                  <Td>
                    <BalanceBadge balance={balance} money={money} t={t} />
                  </Td>
                </ClickRow>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
