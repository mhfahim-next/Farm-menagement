// Sales leads (Admin → Leads): farms to invite to FarmFlows. Pure helpers so
// the import rules and links are easy to check.

export const LEAD_STATUSES = ["not_contacted", "no_answer", "interested", "follow_up", "not_interested", "customer", "do_not_contact"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const isLeadStatus = (v: unknown): v is LeadStatus => typeof v === "string" && (LEAD_STATUSES as readonly string[]).includes(v);

export const LEAD_FARM_TYPES = [
  "Dairy / Cattle",
  "Poultry / Layer",
  "Dairy + Poultry",
  "Agro (mixed)",
  "Goat / Sheep",
  "Duck",
  "Quail",
  "Hatchery",
  "Buffalo",
  "Fish + Agro",
  "Other farm",
] as const;
export const DIVISIONS = ["Dhaka", "Chattogram", "Rajshahi", "Khulna", "Mymensingh", "Rangpur", "Sylhet", "Barishal"] as const;

export const LEAD_TONE: Record<LeadStatus, "default" | "green" | "amber" | "red" | "blue"> = {
  not_contacted: "default",
  no_answer: "amber",
  interested: "blue",
  follow_up: "amber",
  not_interested: "default",
  customer: "green",
  do_not_contact: "red",
};

/** Status words a spreadsheet may use ("Called - no answer"), and the keys themselves. */
const STATUS_WORDS: Record<string, LeadStatus> = {
  "not contacted": "not_contacted",
  "called - no answer": "no_answer",
  "no answer": "no_answer",
  interested: "interested",
  "follow up": "follow_up",
  "not interested": "not_interested",
  customer: "customer",
  "do not contact": "do_not_contact",
};
export function leadStatusFrom(v: string | undefined): LeadStatus {
  const s = (v ?? "").trim().toLowerCase();
  if (isLeadStatus(s)) return s;
  return STATUS_WORDS[s.replace(/[_\s]+/g, " ").replace(/\s*-\s*/g, " - ")] ?? "not_contacted";
}

export type LeadImportRow = {
  name: string;
  farm_type: string;
  district: string | null;
  division: string | null;
  phone: string | null;
  operator: string | null;
  whatsapp_url: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  google_category: string | null;
  country: string | null;
  lat: number | null;
  lng: number | null;
  maps_url: string | null;
  status: LeadStatus;
  notes: string | null;
  source: string | null;
};

const text = (v: string | undefined, max = 500) => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};
const link = (v: string | undefined, re: RegExp) => {
  const t = text(v, 1000);
  return t && re.test(t) ? t : null;
};
const coord = (v: string | undefined, limit: number) => {
  const n = Number((v ?? "").trim());
  return (v ?? "").trim() !== "" && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
};
const oneOf = <T extends string>(list: readonly T[], v: string | undefined) => {
  const t = (v ?? "").trim().toLowerCase();
  return list.find((x) => x.toLowerCase() === t) ?? null;
};

/**
 * Rows of a leads spreadsheet (first row = headings, in any order) as rows for
 * the database. Rows without a name are skipped; unknown types and divisions
 * become "Other farm" / empty, links that aren't http(s) are dropped.
 */
export function leadsFromSheet(sheet: string[][]): { rows: LeadImportRow[]; skipped: number; missing: string[] } {
  const [head = [], ...data] = sheet;
  const at = new Map(head.map((h, i) => [h.trim().toLowerCase(), i]));
  const missing = ["name"].filter((k) => !at.has(k));
  if (missing.length) return { rows: [], skipped: data.length, missing };
  const get = (r: string[], k: string) => (at.has(k) ? r[at.get(k)!] : undefined);
  const rows: LeadImportRow[] = [];
  let skipped = 0;
  for (const r of data) {
    const name = text(get(r, "name"), 200);
    if (!name) {
      if (r.some((c) => c.trim())) skipped++;
      continue;
    }
    rows.push({
      name,
      farm_type: oneOf(LEAD_FARM_TYPES, get(r, "farm_type")) ?? "Other farm",
      district: text(get(r, "district"), 80),
      division: oneOf(DIVISIONS, get(r, "division")),
      phone: text(get(r, "phone"), 40),
      operator: text(get(r, "operator"), 40),
      whatsapp_url: link(get(r, "whatsapp_url"), /^https:\/\/\S+$/),
      email: text(get(r, "email"), 200),
      website: link(get(r, "website"), /^https?:\/\/\S+$/),
      address: text(get(r, "address")),
      google_category: text(get(r, "google_category"), 100),
      country: text(get(r, "country"), 60),
      lat: coord(get(r, "lat"), 90),
      lng: coord(get(r, "lng"), 180),
      maps_url: link(get(r, "maps_url"), /^https:\/\/\S+$/),
      status: leadStatusFrom(get(r, "status")),
      notes: text(get(r, "notes"), 2000),
      source: text(get(r, "source"), 80),
    });
  }
  return { rows, skipped, missing };
}

/** "01711-061095" → "tel:+8801711061095"; numbers with a country code are kept as they are. */
export function telHref(phone: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, "");
  if (/^\+\d{6,15}$/.test(digits)) return `tel:${digits}`;
  if (/^880\d{10}$/.test(digits)) return `tel:+${digits}`;
  if (/^01\d{9}$/.test(digits)) return `tel:+88${digits}`;
  return /^\d{5,15}$/.test(digits) ? `tel:${digits}` : null;
}
