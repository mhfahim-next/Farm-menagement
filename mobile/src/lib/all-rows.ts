// Copied from the website (src/lib/all-rows.ts) so both read every row; change both together.
// The database sends at most 1000 rows for one request, and says nothing when
// it leaves some out. allRowsFetch() is given to the Supabase client as its
// `fetch`: when a list comes back exactly full, it reads the rest too and
// answers with the whole list. So every query in the code gets every row,
// unless it asks for fewer with .limit() or for one part with .range().

const PAGE = 1000;
/** Stops a runaway query (200,000 rows). */
const MAX_PAGES = 200;

/** What makes a row unique, for tables and views without an `id`; pages need a fixed order. */
const KEYS: Record<string, string> = {
  billing_periods: "months",
  blog_post_tags: "post_id,tag_id",
  cash_ledger: "source_id,source",
  cattle_feed_stock: "farm_id",
  cattle_latest_weight: "cattle_id",
  community_votes: "target_id,user_id",
  dashboard_layouts: "farm_id,user_id",
  dropdown_lists: "key",
  dropdown_options: "list_key,value",
  farm_members: "farm_id,user_id",
  fattening_settings: "farm_id",
  feed_settings: "farm_id",
  finance_ledger: "source_id,source",
  flock_stats: "flock_id",
  home_videos: "slug",
  milk_stock_days: "day,farm_id",
  notification_prefs: "user_id",
  payment_methods: "key",
  plans: "key",
  promo_clicks: "promo_id,day",
  reminder_dismissals: "farm_id,user_id,key",
  site_pages: "slug",
  tool_settings: "tool",
  user_presence: "user_id",
};

type Fetch = typeof fetch;

/** The order asked for, plus the row's own key, so no row is read twice or missed between pages. */
export function fixedOrder(table: string, order: string | null) {
  const asked = (order ?? "").split(",").filter(Boolean);
  const names = new Set(asked.map((x) => x.split(".")[0]));
  return [...asked, ...(KEYS[table] ?? "id").split(",").filter((k) => !names.has(k))].join(",");
}

/** How many rows a list answer holds, from its "0-999/*" header. */
function rowsIn(res: Response) {
  const m = /^(\d+)-(\d+)\//.exec(res.headers.get("content-range") ?? "");
  return m ? Number(m[2]) - Number(m[1]) + 1 : 0;
}

export function allRowsFetch(base: Fetch = (...a) => fetch(...a)): Fetch {
  return async (input, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const address = typeof input === "string" ? input : input instanceof URL ? input.href : null;
    const table = address ? /\/rest\/v1\/([a-z0-9_]+)(?:\?|$)/.exec(address)?.[1] : undefined;
    if (method !== "GET" || !address || !table) return base(input, init);

    const url = new URL(address);
    // One part asked for with .range(): only make its order fixed.
    if (url.searchParams.has("offset")) {
      url.searchParams.set("order", fixedOrder(table, url.searchParams.get("order")));
      return base(url.href, init);
    }
    const limit = url.searchParams.has("limit") ? Number(url.searchParams.get("limit")) : Infinity;
    const first = await base(input, init);
    if (!first.ok || limit <= PAGE || rowsIn(first) < PAGE) return first;

    url.searchParams.set("order", fixedOrder(table, url.searchParams.get("order")));
    const rows: unknown[] = [];
    for (let i = 0; i < MAX_PAGES && rows.length < limit; i++) {
      url.searchParams.set("limit", String(Math.min(PAGE, limit - rows.length)));
      url.searchParams.set("offset", String(i * PAGE));
      const res = await base(url.href, init);
      if (!res.ok) return res;
      const part = (await res.json()) as unknown[];
      rows.push(...part);
      if (part.length < PAGE) break;
    }
    const headers = new Headers({ "content-type": "application/json" });
    const total = first.headers.get("content-range")?.split("/")[1] ?? "*";
    headers.set("content-range", `0-${rows.length - 1}/${total}`);
    return new Response(JSON.stringify(rows), { status: 200, headers });
  };
}
