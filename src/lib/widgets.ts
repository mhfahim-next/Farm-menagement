// The widgets of the overview page: what there is, who may have which, and the starting layout. Pure.
import { breedsAnimals, fattens, keepsAnimals, keepsCattle, type FarmKinds } from "./modules.ts";

/** half: a number, two in a row on a phone. full: a list or chart. wide: the whole width on a computer too. */
export type WidgetSize = "half" | "full" | "wide";
export const WIDGET_GROUPS = ["work", "milk", "eggs", "money", "animals", "stock"] as const;
export type WidgetGroup = (typeof WIDGET_GROUPS)[number];
type Who = "staff" | "managers";
type Spec = { group: WidgetGroup; size: WidgetSize; if?: (f: FarmKinds) => boolean; who?: Who; /** The same chart over another time: swapped in place. */ family?: string };

const dairy = (f: FarmKinds) => f.has_dairy;
const layer = (f: FarmKinds) => f.has_layer;

export const WIDGETS = {
  quick: { group: "work", size: "wide", who: "staff" },
  todo: { group: "work", size: "full", if: keepsAnimals },
  calving: { group: "work", size: "full", if: breedsAnimals },
  present: { group: "work", size: "full", who: "managers" },
  milktoday: { group: "milk", size: "half", if: dairy },
  milksoldtoday: { group: "milk", size: "half", if: dairy },
  milkmonth: { group: "milk", size: "half", if: dairy },
  milksoldmonth: { group: "milk", size: "half", if: dairy },
  milkvaluemonth: { group: "milk", size: "half", if: dairy },
  litrecost: { group: "milk", size: "half", if: dairy },
  milkstock: { group: "milk", size: "half", if: dairy },
  milk7: { group: "milk", size: "full", if: dairy, family: "milk" },
  milk30: { group: "milk", size: "full", if: dairy, family: "milk" },
  milk365: { group: "milk", size: "full", if: dairy, family: "milk" },
  milkingcows: { group: "milk", size: "half", if: dairy },
  topcows: { group: "milk", size: "full", if: dairy },
  eggstoday: { group: "eggs", size: "half", if: layer },
  eggsmonth: { group: "eggs", size: "half", if: layer },
  eggssoldmonth: { group: "eggs", size: "half", if: layer },
  eggs7: { group: "eggs", size: "full", if: layer, family: "eggs" },
  eggs30: { group: "eggs", size: "full", if: layer, family: "eggs" },
  eggs365: { group: "eggs", size: "full", if: layer, family: "eggs" },
  moneynow: { group: "money", size: "half" },
  cashbalance: { group: "money", size: "half" },
  bankbalance: { group: "money", size: "half" },
  balancetoday: { group: "money", size: "full" },
  balance7: { group: "money", size: "full" },
  networth: { group: "money", size: "half" },
  owedtome: { group: "money", size: "half" },
  iowe: { group: "money", size: "half" },
  soldtoday: { group: "money", size: "half" },
  spenttoday: { group: "money", size: "half" },
  receivedmonth: { group: "money", size: "half" },
  incomemonth: { group: "money", size: "half" },
  spentmonth: { group: "money", size: "half" },
  profitmonth: { group: "money", size: "half" },
  duelist: { group: "money", size: "full" },
  owelist: { group: "money", size: "full" },
  spendlist: { group: "money", size: "full" },
  topbuyers: { group: "money", size: "full" },
  money6: { group: "money", size: "full" },
  cattle: { group: "animals", size: "half", if: keepsCattle },
  goats: { group: "animals", size: "half", if: (f) => Boolean(f.has_goat) },
  fattening: { group: "animals", size: "half", if: fattens },
  pregnant: { group: "animals", size: "half", if: breedsAnimals },
  bornmonth: { group: "animals", size: "half", if: breedsAnimals },
  boughtmonth: { group: "animals", size: "half", if: keepsAnimals },
  soldmonth: { group: "animals", size: "half", if: keepsAnimals },
  diedmonth: { group: "animals", size: "half", if: keepsAnimals },
  birds: { group: "animals", size: "half", if: layer },
  broilers: { group: "animals", size: "half", if: (f) => Boolean(f.has_broiler) },
  feedstock: { group: "stock", size: "full" },
  feeddays: { group: "stock", size: "half" },
  feedmonth: { group: "stock", size: "half" },
  medstock: { group: "stock", size: "full" },
  expiring: { group: "stock", size: "full" },
  stockvalue: { group: "stock", size: "half" },
  lowstock: { group: "stock", size: "full" },
  wagesdue: { group: "stock", size: "half", who: "managers" },
} satisfies Record<string, Spec>;

export type WidgetId = keyof typeof WIDGETS;
export const WIDGET_IDS = Object.keys(WIDGETS) as WidgetId[];
const spec = (id: WidgetId): Spec => WIDGETS[id];

/** The widgets this person can have on this farm. */
export function allowedWidgets(farm: FarmKinds, role: string): WidgetId[] {
  const manager = role === "owner" || role === "manager";
  const staff = manager || role === "worker";
  return WIDGET_IDS.filter((id) => {
    const s = spec(id);
    return (!s.if || s.if(farm)) && (s.who === "managers" ? manager : s.who === "staff" ? staff : true);
  });
}

/** What someone sees who never arranged anything. */
export function startingLayout(farm: FarmKinds, role: string): WidgetId[] {
  const may = new Set(allowedWidgets(farm, role));
  const halves: WidgetId[] = ["milktoday", "eggstoday", ...(farm.has_dairy || farm.has_layer ? [] : (["cattle", "goats", "broilers"] as const)), "moneynow", "owedtome", "iowe"];
  const numbers = halves.filter((id) => may.has(id));
  // Two in a row on a phone: no hole at the end.
  if (numbers.length % 2) numbers.push("soldtoday");
  const rest: WidgetId[] = ["todo", "milk7", "eggs7", "lowstock"];
  return [...(may.has("quick") ? (["quick"] as const) : []), ...numbers, ...rest.filter((id) => may.has(id))];
}

/** A saved layout, without repeats and without what this person can't (or can no longer) have. */
export function cleanLayout(saved: readonly unknown[], farm: FarmKinds, role: string): WidgetId[] {
  const may = new Set<unknown>(allowedWidgets(farm, role));
  return [...new Set(saved)].filter((id): id is WidgetId => may.has(id));
}

/** Moves the widget at `from` to `to`; the list is unchanged when either is outside it. */
export function moveWidget<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || to < 0 || from >= out.length || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/** Numbers left alone in their row on a phone (two in a row); they take the whole row. */
export function lonelyHalves(order: readonly WidgetId[]): Set<WidgetId> {
  const out = new Set<WidgetId>();
  let run = 0;
  order.forEach((id, i) => {
    run = spec(id).size === "half" ? run + 1 : 0;
    const next = order[i + 1];
    if (run % 2 && (!next || spec(next).size !== "half")) out.add(id);
  });
  return out;
}

export type KindCount = { category: string; /** A bull less than a year old. */ calf: boolean; n: number };

/** How many of each type, in the order of the type list; a bull born less than a year ago counts as a bull calf. */
export function countKinds(animals: { category: string; date_of_birth: string | null }[], order: readonly string[], today: string): KindCount[] {
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const out = new Map<string, KindCount>();
  for (const a of animals) {
    const calf = a.category === "bull" && a.date_of_birth !== null && a.date_of_birth > yearAgo;
    const key = `${a.category}|${calf}`;
    const kind = out.get(key) ?? { category: a.category, calf, n: 0 };
    kind.n++;
    out.set(key, kind);
  }
  const place = (k: KindCount) => (order.includes(k.category) ? order.indexOf(k.category) : order.length);
  return [...out.values()].sort((a, b) => place(a) - place(b) || Number(a.calf) - Number(b.calf));
}

/** The end of the text key of a widget's name: a farm without cattle reads "animals" where others read "cattle". */
export const nameEnding = (id: WidgetId, farm: FarmKinds): "Any" | "" => (!keepsCattle(farm) && ["bornmonth", "boughtmonth", "soldmonth"].includes(id) ? "Any" : "");
