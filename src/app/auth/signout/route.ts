import type { NextRequest } from "next/server";
import { savedLocale } from "@/lib/i18n/core";
import { localePath } from "@/lib/i18n/paths";
import { redirectTo } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return redirectTo(localePath("/login", savedLocale(request)), 303);
}
