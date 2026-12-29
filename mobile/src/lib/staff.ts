// Copied from the website (src/lib/staff.ts) so both show the same numbers; change both together.
// Salary maths for farm workers. Pure functions (no I/O) so the rules are
// easy to test and to reuse in a mobile app.

export type AttendanceStatus = "present" | "absent" | "half_day" | "leave";

export function daysInMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export type Payroll = {
  present: number;
  absent: number;
  halfDays: number;
  leave: number;
  /** Salary withheld for absences (a half day counts half). */
  deduction: number;
  /** Salary owed for the month after deductions. */
  payable: number;
  /** Salary + advances already paid for the month. */
  paid: number;
  bonus: number;
  /** payable − paid; negative means paid ahead. */
  balance: number;
};

/**
 * Days without an attendance mark count as worked, so a farm that only notes
 * exceptions (absent / half day) still gets the right figure. Leave is paid.
 */
/**
 * Days of `month` the worker could have worked so far: from the 1st (or their
 * joining date) up to today (or the month's last day).
 */
export function workDaysSoFar(month: string, today: string, joinDate?: string | null) {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
  const from = joinDate && joinDate > first ? joinDate : first;
  const to = today < last ? today : last;
  if (to < from) return 0;
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
}

export function payroll(
  monthlySalary: number,
  month: string,
  attendance: { status: AttendanceStatus }[],
  payments: { pay_type: "salary" | "advance" | "bonus"; amount: number }[],
  /** Days counted so far (see workDaysSoFar); unmarked days among them are present. */
  daysSoFar?: number,
): Payroll {
  const count = (s: AttendanceStatus) => attendance.filter((a) => a.status === s).length;
  const absent = count("absent");
  const halfDays = count("half_day");
  const perDay = monthlySalary / daysInMonth(month);
  const deduction = Math.round(perDay * (absent + halfDays * 0.5) * 100) / 100;
  const payable = Math.max(0, Math.round((monthlySalary - deduction) * 100) / 100);
  const paid = payments.filter((p) => p.pay_type !== "bonus").reduce((s, p) => s + Number(p.amount), 0);
  const bonus = payments.filter((p) => p.pay_type === "bonus").reduce((s, p) => s + Number(p.amount), 0);
  return {
    // Nobody marks "present": every day so far without a mark counts as present.
    present:
      daysSoFar === undefined
        ? count("present")
        : Math.max(0, daysSoFar - count("absent") - count("half_day") - count("leave")),
    absent,
    halfDays,
    leave: count("leave"),
    deduction,
    payable,
    paid,
    bonus,
    balance: Math.round((payable - paid) * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// Running account: every month from a starting month, carried forward
// ---------------------------------------------------------------------------

export type LedgerMonth = {
  month: string;
  /** Salary earned that month, after absences (part of the month if joined or left in it). */
  earned: number;
  deduction: number;
  absent: number;
  halfDays: number;
  /** Salary + advances paid for the month (bonus not included). */
  paid: number;
  bonus: number;
  /** Running balance at the end of the month: + still owed to the worker, − taken in advance. */
  closing: number;
  current: boolean;
};

export type Ledger = {
  /** First month counted (YYYY-MM). */
  start: string;
  opening: number;
  months: LedgerMonth[];
  /** + the farm owes the worker this much; − the worker has taken this much in advance. */
  balance: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function nextMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * First month of the account: the one the owner chose, otherwise the month of the
 * first payment noted (or this month), never before the worker joined.
 */
export function ledgerStart(opts: { chosen?: string | null; joinDate: string; firstPayMonth?: string | null; today: string }) {
  const now = opts.today.slice(0, 7);
  const joined = opts.joinDate.slice(0, 7);
  let start = opts.chosen?.slice(0, 7) ?? (opts.firstPayMonth && opts.firstPayMonth.slice(0, 7) < now ? opts.firstPayMonth.slice(0, 7) : now);
  if (start < joined) start = joined;
  return start;
}

/** An earlier salary: it counted for the months before `until` (YYYY-MM). */
export type PastSalary = { until: string; amount: number | string };

/** The salary that counted in a month; without a history, today's salary. */
export function salaryIn(month: string, now: number, history?: PastSalary[] | null) {
  const past = (history ?? []).filter((h) => h.until > month).sort((a, b) => a.until.localeCompare(b.until))[0];
  return past ? Number(past.amount) : now;
}

export function staffLedger(opts: {
  monthlySalary: number;
  /** Salaries before the last raises, so a raise leaves earlier months as they were. */
  salaryHistory?: PastSalary[] | null;
  start: string;
  today: string;
  joinDate: string;
  leftDate?: string | null;
  opening?: number;
  /** Days not present (present days need not be stored). */
  absences: { att_date: string; status: AttendanceStatus }[];
  payments: { pay_month: string; pay_type: "salary" | "advance" | "bonus"; amount: number }[];
}): Ledger {
  const opening = round2(Number(opts.opening ?? 0));
  const nowMonth = opts.today.slice(0, 7);
  const leftMonth = opts.leftDate?.slice(0, 7);
  // A worker who left stops at their last month; a start after today shows nothing yet.
  const end = leftMonth && leftMonth < nowMonth ? leftMonth : nowMonth;
  const months: LedgerMonth[] = [];
  let balance = opening;

  for (let m = opts.start; m <= end; m = nextMonth(m)) {
    const last = m === end;
    const pay = opts.payments.filter((p) => {
      const pm = p.pay_month.slice(0, 7);
      // Money noted for a later month (an advance on next month's pay) shows in the last row.
      return pm === m || (last && pm > m);
    });
    const salary = salaryIn(m, opts.monthlySalary, opts.salaryHistory);
    const p = payroll(
      salary,
      m,
      opts.absences.filter((a) => a.att_date.slice(0, 7) === m),
      pay,
    );
    // Joined or left part-way through: only the days in between are paid.
    const days = daysInMonth(m);
    const firstDay = opts.joinDate.slice(0, 7) === m ? Number(opts.joinDate.slice(8, 10)) : 1;
    const lastDay = leftMonth === m ? Number(opts.leftDate!.slice(8, 10)) : days;
    const share = Math.max(0, lastDay - firstDay + 1) / days;
    const earned = share < 1 ? round2(Math.max(0, salary * share - p.deduction)) : p.payable;
    balance = round2(balance + earned - p.paid);
    months.push({
      month: m,
      earned,
      deduction: p.deduction,
      absent: p.absent,
      halfDays: p.halfDays,
      paid: p.paid,
      bonus: p.bonus,
      closing: balance,
      current: m === nowMonth,
    });
  }
  // Payments for months before the start are covered by the opening balance.
  return { start: opts.start, opening, months, balance };
}
