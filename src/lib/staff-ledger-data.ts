import "server-only";
import type { FarmContext } from "@/lib/auth";
import { ledgerStart, staffLedger, type AttendanceStatus, type Ledger, type PastSalary } from "@/lib/staff";

type StaffRow = {
  id: string;
  monthly_salary: number | string;
  salary_history?: PastSalary[] | null;
  join_date: string;
  left_date?: string | null;
  ledger_start?: string | null;
  opening_balance?: number | string | null;
};
type Payment = { staff_id: string; pay_month: string; pay_type: "salary" | "advance" | "bonus"; amount: number };
type Absence = { staff_id: string; att_date: string; status: AttendanceStatus };

const PAGE = 1000;

/** Every row of a query, page by page (the API returns at most 1000 at a time). */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let from = 0; from < 200_000; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

/** The running salary account of each worker given (one farm). */
export async function loadStaffLedgers(
  supabase: FarmContext["supabase"],
  farmId: string,
  staff: StaffRow[],
  today: string,
): Promise<Map<string, Ledger>> {
  const result = new Map<string, Ledger>();
  if (staff.length === 0) return result;
  const ids = staff.map((s) => s.id);

  const payments = await all<Payment>((a, b) =>
    supabase
      .from("staff_payments")
      .select("staff_id, pay_month, pay_type, amount")
      .eq("farm_id", farmId)
      .in("staff_id", ids)
      .order("pay_month")
      .order("id")
      .range(a, b),
  );
  const firstPay = new Map<string, string>();
  for (const p of payments) if (!firstPay.has(p.staff_id)) firstPay.set(p.staff_id, p.pay_month);

  const starts = new Map(
    staff.map((s) => [
      s.id,
      ledgerStart({ chosen: s.ledger_start, joinDate: s.join_date, firstPayMonth: firstPay.get(s.id), today }),
    ]),
  );
  const earliest = [...starts.values()].sort()[0];
  const absences = await all<Absence>((a, b) =>
    supabase
      .from("staff_attendance")
      .select("staff_id, att_date, status")
      .eq("farm_id", farmId)
      .in("staff_id", ids)
      .neq("status", "present")
      .gte("att_date", `${earliest}-01`)
      .order("att_date")
      .order("id")
      .range(a, b),
  );

  for (const s of staff) {
    result.set(
      s.id,
      staffLedger({
        monthlySalary: Number(s.monthly_salary),
        salaryHistory: s.salary_history,
        start: starts.get(s.id)!,
        today,
        joinDate: s.join_date,
        leftDate: s.left_date,
        opening: Number(s.opening_balance ?? 0),
        absences: absences.filter((x) => x.staff_id === s.id),
        payments: payments.filter((x) => x.staff_id === s.id),
      }),
    );
  }
  return result;
}
