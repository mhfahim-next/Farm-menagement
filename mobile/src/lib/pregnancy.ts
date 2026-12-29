// Copied from the website (src/lib/pregnancy.ts) so both show the same numbers; change both together.
// Pregnancy tracker maths: how far along each pregnant animal is and when she
// is due. Pure functions (no I/O) on top of the breeding status, so they are
// easy to test and to reuse in the mobile app.

import { addDays, daysBetween } from "./breeding.ts";

/** Calving within this many days counts as "due soon". */
export const DUE_SOON_DAYS = 21;

export type Trimester = 1 | 2 | 3;
export type PregnancyStage = "early" | "mid" | "late" | "due_soon" | "overdue";

export type PregnancyProgress = {
  /** Service / AI date the pregnancy is counted from. */
  serviceDate: string;
  expectedCalving: string;
  /** Today minus the service date (0 on the day of service). */
  daysPregnant: number;
  /** Expected calving minus today; negative once she is overdue. */
  daysLeft: number;
  trimester: Trimester;
  stage: PregnancyStage;
  /** 0–100, for a progress bar. */
  percent: number;
};

/**
 * Where a pregnancy stands today. `expectedCalving` is the stored date when the
 * farmer set one; otherwise it is the service date plus the species' gestation.
 */
export function pregnancyProgress({
  serviceDate,
  expectedCalving,
  gestationDays,
  today,
}: {
  serviceDate: string;
  expectedCalving?: string | null;
  gestationDays: number;
  today: string;
}): PregnancyProgress {
  const due = expectedCalving ?? addDays(serviceDate, gestationDays);
  const daysPregnant = Math.max(0, daysBetween(serviceDate, today));
  const daysLeft = daysBetween(today, due);
  // A stored due date may differ from the default gestation; measure against
  // the real span so the bar and trimester end at her own due date.
  const span = Math.max(1, daysBetween(serviceDate, due));
  const third = span / 3;
  const trimester: Trimester = daysPregnant < third ? 1 : daysPregnant < 2 * third ? 2 : 3;
  const stage: PregnancyStage =
    daysLeft < 0 ? "overdue" : daysLeft <= DUE_SOON_DAYS ? "due_soon" : trimester === 1 ? "early" : trimester === 2 ? "mid" : "late";
  const percent = Math.min(100, Math.round((daysPregnant / span) * 100));
  return { serviceDate, expectedCalving: due, daysPregnant, daysLeft, trimester, stage, percent };
}

/** Pregnant animals with their progress, soonest due first (overdue on top). */
export function pregnancyBoard<
  T extends {
    status: { state: string; lastInsemination: string | null; expectedCalving: string | null };
    tag_number: string;
  },
>(animals: T[], today: string, gestationFor: (animal: T) => number): (T & { pregnancy: PregnancyProgress })[] {
  return animals
    .filter((a) => a.status.state === "pregnant" && (a.status.lastInsemination || a.status.expectedCalving))
    .map((a) => ({
      ...a,
      pregnancy: pregnancyProgress({
        // Without a service on record, counted back from the expected day.
        serviceDate: a.status.lastInsemination ?? addDays(a.status.expectedCalving!, -gestationFor(a)),
        expectedCalving: a.status.expectedCalving,
        gestationDays: gestationFor(a),
        today,
      }),
    }))
    .sort(
      (a, b) =>
        a.pregnancy.expectedCalving.localeCompare(b.pregnancy.expectedCalving) ||
        a.tag_number.localeCompare(b.tag_number, undefined, { numeric: true }),
    );
}
