import { createBrowserClient } from "@supabase/ssr";
import { allRowsFetch } from "@/lib/all-rows";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

export function createClient() {
  return createBrowserClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: allRowsFetch() } });
}
