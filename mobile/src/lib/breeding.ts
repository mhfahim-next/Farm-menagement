// Copied from the website (src/lib/breeding.ts) so both show the same numbers; change both together.
// Reproduction status of a cow, derived from her breeding events.
// Pure functions (no I/O) so the rules are easy to test and to reuse in a
// mobile app.

export const HEAT_CYCLE_DAYS = 21;
export const GESTATION_DAYS = 283;
/** Default for when to check an inseminated cow; a super admin can change it (system_settings). */
export const PREGNANCY_CHECK_AFTER_DAYS = 45;
/** Dry cows off this many days before calving. */
export const DRY_OFF_BEFORE_CALVING_DAYS = 60;
/** Cow still not bred this long after calving → flag for service. */
export const VOLUNTARY_WAIT_DAYS = 60;

/** An uncertain pregnancy check is repeated after this many days. */
export const RECHECK_AFTER_DAYS = 14;

/** All the admin-editable numbers behind the breeding calendar. */
export type BreedingRules = {
  pregnancyCheckDays: number;
  gestationDays: number;
  heatCycleDays: number;
  dryOffDays: number;
  voluntaryWaitDays: number;
};

/** Defaults for goats and sheep (gestation is admin-editable). */
export const GOAT_GESTATION_DAYS = 150;
export const SHEEP_GESTATION_DAYS = 147;
export const SHEEP_HEAT_CYCLE_DAYS = 17;

/** The calendar for one species, from the cattle rules and the goat / sheep gestation. */
export function rulesForSpecies(
  cattle: BreedingRules,
  species: string | null | undefined,
  small: { goatGestationDays: number; sheepGestationDays: number } = { goatGestationDays: GOAT_GESTATION_DAYS, sheepGestationDays: SHEEP_GESTATION_DAYS },
): BreedingRules {
  if (species === "goat") return { ...cattle, gestationDays: small.goatGestationDays, heatCycleDays: HEAT_CYCLE_DAYS, dryOffDays: 0 };
  if (species === "sheep") return { ...cattle, gestationDays: small.sheepGestationDays, heatCycleDays: SHEEP_HEAT_CYCLE_DAYS, dryOffDays: 0 };
  return cattle;
}

export const DEFAULT_BREEDING_RULES: BreedingRules = {
  pregnancyCheckDays: PREGNANCY_CHECK_AFTER_DAYS,
  gestationDays: GESTATION_DAYS,
  heatCycleDays: HEAT_CYCLE_DAYS,
  dryOffDays: DRY_OFF_BEFORE_CALVING_DAYS,
  voluntaryWaitDays: VOLUNTARY_WAIT_DAYS,
};

/**
 * Turns the stored "standing, mucus" into labels from the admin-managed
 * heat_sign list. Older free-text values are shown as they are.
 */
export function heatSignsText(o: (list: "heat_sign", value: string) => string, raw: string | null) {
  if (!raw) return null;
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => o("heat_sign", part))
    .join(", ");
}

export type BreedingEventLite = {
  event_type: "heat" | "insemination" | "pregnancy_check" | "calving" | "dry_off";
  event_date: string; // YYYY-MM-DD
  event_time?: string | null; // HH:MM[:SS]
  result: string | null;
  expected_calving_date: string | null;
  created_at?: string;
};

export type ReproState = "pregnant" | "inseminated" | "open";

export type ReproStatus = {
  state: ReproState;
  lastCalving: string | null;
  lastHeat: string | null;
  lastInsemination: string | null;
  inseminationCount: number; // services since last calving
  /** Open cows: when the next heat is expected (21 days after the last heat). */
  nextHeatExpected: string | null;
  /** Inseminated cows: when to check for pregnancy. */
  pregnancyCheckDue: string | null;
  /** Inseminated cows: if no heat is seen, the date she should have returned. */
  returnToHeatBy: string | null;
  expectedCalving: string | null;
  dryOffDue: string | null;
  /** Open cow, calved long ago, never served. */
  serviceOverdue: boolean;
  daysOpen: number | null;
};

export function addDays(date: string, days: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round(
    (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000,
  );
}

const isPositive = (r: string | null) => r?.trim().toLowerCase() === "positive";
const isUncertain = (r: string | null) => r?.trim().toLowerCase() === "uncertain";

export function reproStatus(
  events: BreedingEventLite[],
  today: string,
  rulesOrCheckDays: Partial<BreedingRules> | number = {},
): ReproStatus {
  const rules: BreedingRules = {
    ...DEFAULT_BREEDING_RULES,
    ...(typeof rulesOrCheckDays === "number" ? { pregnancyCheckDays: rulesOrCheckDays } : rulesOrCheckDays),
  };
  // Oldest → newest; same-day ties use the time of day when both have one, then insertion time.
  const sorted = [...events].sort(
    (a, b) =>
      a.event_date.localeCompare(b.event_date) ||
      (a.event_time && b.event_time ? a.event_time.localeCompare(b.event_time) : 0) ||
      (a.created_at ?? "").localeCompare(b.created_at ?? ""),
  );
  const last = (type: BreedingEventLite["event_type"]) =>
    [...sorted].reverse().find((e) => e.event_type === type) ?? null;

  const calving = last("calving");
  const lastCalvingDate = calving?.event_date ?? null;
  // Only look at what happened since the last calving; earlier cycles are over.
  const cycle = sorted.filter((e) => !lastCalvingDate || e.event_date >= lastCalvingDate);

  const inseminations = cycle.filter((e) => e.event_type === "insemination");
  const lastInsem = inseminations.at(-1) ?? null;
  const heats = cycle.filter((e) => e.event_type === "heat");
  const lastHeat = heats.at(-1) ?? null;

  let state: ReproState = "open";
  let expectedCalving: string | null = null;
  let pregnancyCheckDue: string | null = null;
  let returnToHeatBy: string | null = null;

  if (lastInsem) {
    const after = (e: BreedingEventLite) =>
      e.event_date > lastInsem.event_date ||
      (e.event_date === lastInsem.event_date && e.event_type !== "insemination");
    const checks = cycle.filter((e) => e.event_type === "pregnancy_check" && after(e));
    const lastCheck = checks.at(-1) ?? null;
    // A heat seen after the insemination means she did not hold.
    const heatAfter = heats.some((h) => h.event_date > lastInsem.event_date);

    if (lastCheck && isPositive(lastCheck.result)) {
      state = "pregnant";
      expectedCalving = lastCheck.expected_calving_date ?? lastInsem.expected_calving_date ?? addDays(lastInsem.event_date, rules.gestationDays);
    } else if (!lastCheck && !heatAfter) {
      state = "inseminated";
      pregnancyCheckDue = addDays(lastInsem.event_date, rules.pregnancyCheckDays);
      returnToHeatBy = addDays(lastInsem.event_date, rules.heatCycleDays);
    } else if (lastCheck && isUncertain(lastCheck.result) && !heats.some((h) => h.event_date > lastCheck.event_date)) {
      // Not sure yet: she still counts as inseminated, and is checked again.
      state = "inseminated";
      pregnancyCheckDue = addDays(lastCheck.event_date, RECHECK_AFTER_DAYS);
    }
  } else {
    // Found pregnant without a service on record (bought pregnant, or served by a bull nobody saw).
    const lastCheck = cycle.filter((e) => e.event_type === "pregnancy_check" && (!calving || e.event_date > calving.event_date)).at(-1);
    if (lastCheck && isPositive(lastCheck.result) && !heats.some((h) => h.event_date > lastCheck.event_date)) {
      state = "pregnant";
      expectedCalving = lastCheck.expected_calving_date;
    }
  }

  // Heat/insemination that is superseded by a later outcome no longer counts.
  const lastHeatDate = lastHeat?.event_date ?? null;
  const nextHeatExpected =
    state === "open"
      ? lastHeatDate
        ? addDays(lastHeatDate, rules.heatCycleDays)
        : null
      : null;

  const daysSinceCalving = lastCalvingDate ? daysBetween(lastCalvingDate, today) : null;
  const serviceOverdue =
    state === "open" &&
    lastCalvingDate !== null &&
    inseminations.length === 0 &&
    daysSinceCalving !== null &&
    daysSinceCalving > rules.voluntaryWaitDays;

  // Goats and sheep are not dried off (dryOffDays = 0). Once she has been
  // dried off in this pregnancy there is nothing left to remind about.
  const driedOff = cycle.some((e) => e.event_type === "dry_off" && (!lastInsem || e.event_date >= lastInsem.event_date));
  const dryOffDue = expectedCalving && rules.dryOffDays > 0 && !driedOff ? addDays(expectedCalving, -rules.dryOffDays) : null;

  return {
    state,
    lastCalving: lastCalvingDate,
    lastHeat: lastHeatDate,
    lastInsemination: lastInsem?.event_date ?? null,
    inseminationCount: inseminations.length,
    nextHeatExpected,
    pregnancyCheckDue,
    returnToHeatBy,
    expectedCalving,
    dryOffDue,
    serviceOverdue,
    daysOpen:
      state === "open" && lastCalvingDate !== null ? daysSinceCalving : null,
  };
}

/**
 * Cows not milked on `day`: dried off before it, with no calving since. On the
 * day she is dried off she can still have been milked, so she is dry from the next.
 */
export function dryCowIds(events: { cattle_id: string; event_type: string; event_date: string }[], day: string): Set<string> {
  const dried = new Map<string, string>();
  const calved = new Map<string, string>();
  for (const e of events) {
    const last = e.event_type === "dry_off" && e.event_date < day ? dried : e.event_type === "calving" && e.event_date <= day ? calved : null;
    if (last && e.event_date > (last.get(e.cattle_id) ?? "")) last.set(e.cattle_id, e.event_date);
  }
  return new Set([...dried].filter(([id, date]) => date > (calved.get(id) ?? "")).map(([id]) => id));
}

// ---------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------

export type BreedingAlertKind =
  | "heat_expected"
  | "return_to_heat"
  | "pregnancy_check"
  | "dry_off"
  | "calving_soon"
  | "service_overdue";

export type BreedingAlert = {
  kind: BreedingAlertKind;
  /** The date the alert is about (null for service_overdue). */
  date: string | null;
  /** Negative = already past. */
  daysUntil: number;
};

/** Days either side of the predicted heat date when we tell the farmer to watch. */
const HEAT_WINDOW_DAYS = 3;

export function breedingAlerts(status: ReproStatus, today: string): BreedingAlert[] {
  const alerts: BreedingAlert[] = [];
  const until = (d: string) => daysBetween(today, d);

  if (status.state === "open" && status.nextHeatExpected) {
    const n = until(status.nextHeatExpected);
    if (n >= -HEAT_WINDOW_DAYS && n <= HEAT_WINDOW_DAYS) {
      alerts.push({ kind: "heat_expected", date: status.nextHeatExpected, daysUntil: n });
    }
  }
  if (status.state === "inseminated") {
    if (status.returnToHeatBy) {
      const n = until(status.returnToHeatBy);
      if (n >= -HEAT_WINDOW_DAYS && n <= HEAT_WINDOW_DAYS) {
        alerts.push({ kind: "return_to_heat", date: status.returnToHeatBy, daysUntil: n });
      }
    }
    if (status.pregnancyCheckDue) {
      const n = until(status.pregnancyCheckDue);
      if (n <= 7) alerts.push({ kind: "pregnancy_check", date: status.pregnancyCheckDue, daysUntil: n });
    }
  }
  if (status.state === "pregnant") {
    if (status.dryOffDue) {
      const n = until(status.dryOffDue);
      if (n <= 7) alerts.push({ kind: "dry_off", date: status.dryOffDue, daysUntil: n });
    }
    if (status.expectedCalving) {
      const n = until(status.expectedCalving);
      if (n <= 21) alerts.push({ kind: "calving_soon", date: status.expectedCalving, daysUntil: n });
    }
  }
  if (status.serviceOverdue) alerts.push({ kind: "service_overdue", date: null, daysUntil: 0 });

  return alerts;
}
