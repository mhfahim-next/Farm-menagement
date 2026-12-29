import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createTokenClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { allRowsFetch } from "@/lib/all-rows";
import { appRequest } from "@/lib/app-request";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";
import { strictReads } from "./strict-reads";

function cookieClient(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { fetch: allRowsFetch() },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

export async function createClient() {
  // A request from the app (see lib/app-request): the person's own session
  // token instead of cookies. Same client API, same row-level security.
  const app = appRequest();
  if (app) {
    return createTokenClient(SUPABASE_URL, SUPABASE_KEY, {
      global: { fetch: allRowsFetch(), headers: { Authorization: `Bearer ${app.token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    }) as unknown as ReturnType<typeof cookieClient>;
  }
  const client = cookieClient(await cookies());
  // A form being saved answers with a message of its own, so what was typed stays on the screen.
  return (await headers()).has("next-action") ? client : strictReads(client);
}
