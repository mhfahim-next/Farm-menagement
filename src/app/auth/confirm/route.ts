import type { EmailOtpType, User } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { recordPresence } from "@/lib/geo";
import { createClient } from "@/lib/supabase/server";
import { savedLocale } from "@/lib/i18n/core";
import { localePath } from "@/lib/i18n/paths";
import { redirectTo } from "@/lib/redirect";
import { sitePath } from "@/lib/safe-path";

// Accounts that existed before Google login (or whose profile row was made without
// the Google data) get their empty name and photo filled in. Existing values are kept.
async function fillProfileFromGoogle(supabase: Awaited<ReturnType<typeof createClient>>, user: User) {
  const meta = user.user_metadata ?? {};
  const name = String(meta.full_name ?? meta.name ?? "").trim().slice(0, 120);
  const photo = String(meta.avatar_url ?? meta.picture ?? "");
  const { data: profile } = await supabase.from("profiles").select("full_name, avatar_url").eq("id", user.id).maybeSingle();
  if (!profile) return;
  const patch: { full_name?: string; avatar_url?: string } = {};
  if (!profile.full_name && name) patch.full_name = name;
  if (!profile.avatar_url && /^https:\/\/\S+$/.test(photo) && photo.length <= 500) patch.avatar_url = photo;
  if (Object.keys(patch).length) await supabase.from("profiles").update(patch).eq("id", user.id);
}

// Target of the links in Supabase auth emails (signup confirmation,
// magic link, password recovery).
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  // Google (or the user) cancelled / refused the sign-in.
  if (searchParams.get("error")) return redirectTo(`${localePath("/login", savedLocale(request))}?error=oauth`);
  // A password reset link always leads to choosing the new password.
  const next = type === "recovery" ? "/new-password" : (sitePath(searchParams.get("next")) ?? "/dashboard");

  const supabase = await createClient();

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      await recordPresence(supabase, type === "signup" ? "signup" : "login");
      return redirectTo(next);
    }
    console.error("Sign-in link failed (verifyOtp):", error.message);
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Google sign-in creates the account on first use: count that as a sign-up.
      const isNew = !!data.user && Date.now() - Date.parse(data.user.created_at) < 2 * 60_000;
      await recordPresence(supabase, isNew ? "signup" : "login");
      if (data.user) await fillProfileFromGoogle(supabase, data.user);
      return redirectTo(next);
    }
    // Shows in the host's log (Vercel logs, cPanel stderr.log): e.g. an expired
    // code, or no code verifier cookie because the sign-in started on another address.
    console.error("Sign-in failed (exchangeCodeForSession):", error.message);
  }

  return redirectTo(`${localePath("/login", savedLocale(request))}?error=link`);
}
