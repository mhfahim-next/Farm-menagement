// Row types mirroring supabase/migrations. Regenerate with
// `npx supabase gen types typescript` once the project is linked.

export type Role = "owner" | "manager" | "worker" | "vet" | "viewer";

export type Farm = {
  id: string;
  name: string;
  owner_id: string;
  location: string | null;
  currency: string;
  has_dairy: boolean;
  has_layer: boolean;
  has_goat?: boolean;
  has_fattening?: boolean;
  has_broiler?: boolean;
  plan: "free" | "pro" | "business";
  /** When the paid period ends (null = no end date). */
  plan_expires_at?: string | null;
  /** Show profit per animal (the farm can turn it off in settings). */
  show_animal_profit?: boolean;
  suspended: boolean;
  created_at: string;
};

export type Cattle = {
  id: string;
  farm_id: string;
  tag_number: string;
  name: string | null;
  breed: string | null;
  sex: "female" | "male";
  /** Value from the admin-managed cattle_category list. */
  category: string;
  status: "active" | "sold" | "dead" | "archived";
  date_of_birth: string | null;
  purchase_date: string | null;
  purchase_price: number | null;
  mother_id: string | null;
  father: string | null;
  notes: string | null;
  species?: "cattle" | "goat" | "sheep";
  /** Being fattened for sale (Qurbani). */
  is_fattening?: boolean;
  fattening_start?: string | null;
  target_weight_kg?: number | null;
  created_at: string;
};

export type MilkRecord = {
  id: string;
  cattle_id: string;
  record_date: string;
  session: "morning" | "evening" | "other";
  quantity_liters: number;
  fat_percent: number | null;
  notes: string | null;
};

export type HealthRecord = {
  id: string;
  farm_id?: string;
  cattle_id: string;
  record_date: string;
  record_type: HealthRecordType;
  description: string;
  product: string | null;
  dose: string | null;
  batch_number: string | null;
  interval_days: number | null;
  next_due_date: string | null;
  medicine: string | null;
  vet_name: string | null;
  cost: number | null;
  withdrawal_until: string | null;
  /** Taken from the farm's stock (kept in step by the database). */
  stock_item_id?: string | null;
  stock_qty?: number | null;
};

export type HealthRecordType =
  | "vaccination"
  | "deworming"
  | "parasite_control"
  | "treatment"
  | "checkup";

export type BreedingEvent = {
  id: string;
  cattle_id: string;
  event_date: string;
  event_time: string | null;
  event_type: "heat" | "insemination" | "pregnancy_check" | "calving" | "dry_off";
  bull_or_semen: string | null;
  result: string | null;
  expected_calving_date: string | null;
  heat_signs: string | null;
  technician: string | null;
  cost: number | null;
  notes: string | null;
};

export type Flock = {
  id: string;
  farm_id: string;
  name: string;
  breed: string | null;
  shed: string | null;
  placed_date: string;
  age_at_placement_weeks: number;
  initial_count: number;
  status: "active" | "sold" | "culled";
  /** layer, or a meat batch (broiler / sonali). */
  kind?: "layer" | "broiler" | "sonali";
  /** Price paid per day-old chick (meat batches). */
  chick_price?: number | null;
  notes: string | null;
};

export type FlockStats = {
  flock_id: string;
  initial_count: number;
  total_mortality: number;
  total_culled: number;
  current_count: number;
  total_eggs: number;
  total_feed_kg: number;
  total_sold?: number;
  total_sold_kg?: number;
  total_sales?: number;
};

export type FlockDailyLog = {
  id: string;
  flock_id: string;
  log_date: string;
  eggs_collected: number;
  eggs_broken: number;
  mortality: number;
  culled: number;
  feed_kg: number | null;
  feed_item_id?: string | null;
  water_liters: number | null;
  /** Average live weight of a sample of birds, grams (meat batches). */
  avg_weight_g?: number | null;
  notes: string | null;
};

export type Transaction = {
  id: string;
  txn_date: string;
  txn_type: "income" | "expense";
  module: import("./modules").Module;
  category: string;
  amount: number;
  description: string | null;
};

export type ActionState = { error?: string; success?: string } | null;

// Rows returned by the admin_* functions (see supabase/migrations).
export type AdminUserRow = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  is_super_admin: boolean;
  banned: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  farm_count: number;
  account_type: "farmer" | "doctor";
  doctor_reg_no: string | null;
  doctor_specialty: string | null;
  doctor_verified: boolean;
  total_count: number;
};

export type AdminFarmRow = {
  id: string;
  name: string;
  owner_id: string;
  owner_email: string | null;
  owner_name: string | null;
  plan: "free" | "pro" | "business";
  suspended: boolean;
  currency: string;
  has_dairy: boolean;
  has_layer: boolean;
  created_at: string;
  members: number;
  cattle: number;
  flocks: number;
  total_count: number;
};

export type AdminStats = {
  users: number;
  users_7d: number;
  users_30d: number;
  banned_users: number;
  farms: number;
  suspended_farms: number;
  cattle: number;
  flocks: number;
  milk_30d_liters: number;
  eggs_30d: number;
  plans: Record<string, number>;
};

export type AuditRow = {
  id: number;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export type AdminRequestRow = {
  id: string;
  farm_id: string;
  requested_by: string | null;
  kind: "upgrade" | "support";
  plan_requested: string | null;
  subject: string | null;
  message: string | null;
  priority: boolean;
  status: "open" | "approved" | "rejected" | "resolved";
  admin_reply: string | null;
  created_at: string;
};

export type FlockHealthRecord = {
  id: string;
  farm_id?: string;
  flock_id: string;
  record_date: string;
  record_type: HealthRecordType;
  product: string;
  dose: string | null;
  batch_number: string | null;
  vet_name: string | null;
  cost: number | null;
  interval_days: number | null;
  next_due_date: string | null;
  withdrawal_until: string | null;
  notes: string | null;
};
