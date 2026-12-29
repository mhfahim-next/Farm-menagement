"use server";

import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE } from "@/lib/i18n/core";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getI18n } from "@/lib/i18n/server";
import { str } from "@/lib/form";
import type { ActionState } from "@/lib/types";
import { recordPresence } from "@/lib/geo";
import { SITE_URL } from "@/lib/site";
import { localePath } from "@/lib/i18n/paths";
import { sitePath } from "@/lib/safe-path";

/** The signed-in app opens in the language of the page the person signed in on. */
async function keepLocale() {
  const { locale } = await getI18n();
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}

export async function login(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const email = str(formData, "email");
  const password = str(formData, "password");
  if (!email || !password) return { error: t("auth.enterCredentials") };

  const supabase = await createClient();
  const { data: signedIn, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === "user_banned") return { error: t("auth.banned") };
    if (error.code === "invalid_credentials") return { error: t("auth.invalidCredentials") };
    return { error: error.message };
  }
  await recordPresence(supabase, "login");
  await keepLocale();

  // Doctors have no farm of their own: send them to their console by default.
  const wanted = str(formData, "next");
  if (!wanted && signedIn.user) {
    const { data: profile } = await supabase.from("profiles").select("account_type").eq("id", signedIn.user.id).maybeSingle();
    if (profile?.account_type === "doctor") redirect("/doctor");
  }
  redirect(sitePath(wanted) ?? "/dashboard");
}

export async function signupDoctor(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const fullName = str(formData, "full_name");
  const email = str(formData, "email");
  const password = str(formData, "password");
  const regNo = str(formData, "doctor_reg_no");
  if (!fullName || !email || !password) return { error: t("auth.allRequired") };
  if (!regNo) return { error: t("doctor.regRequired") };
  if (password.length < 8) return { error: t("auth.passwordShort") };

  const origin = process.env.NEXT_PUBLIC_SITE_URL ? SITE_URL : ((await headers()).get("origin") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        account_type: "doctor",
        doctor_reg_no: regNo,
        doctor_specialty: str(formData, "doctor_specialty") ?? "",
        phone: str(formData, "phone") ?? "",
      },
      emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/doctor")}`,
    },
  });
  if (error) {
    return { error: error.code === "user_already_exists" ? t("auth.alreadyExists") : error.message };
  }
  await keepLocale();
  if (data.session) {
    await recordPresence(supabase, "signup");
    redirect("/doctor");
  }
  return { success: t("auth.checkEmail") };
}

export async function signup(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const fullName = str(formData, "full_name");
  const email = str(formData, "email");
  const password = str(formData, "password");
  if (!fullName || !email || !password) return { error: t("auth.allRequired") };
  if (password.length < 8) return { error: t("auth.passwordShort") };

  const origin =
    process.env.NEXT_PUBLIC_SITE_URL ? SITE_URL : ((await headers()).get("origin") ?? "");
  // A plan picked on the home page is carried through sign-up to onboarding.
  const chosen = str(formData, "plan");
  const next = chosen && /^[a-z][a-z0-9_]{1,29}$/.test(chosen) ? `/onboarding?plan=${chosen}` : "/onboarding";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    return { error: error.code === "user_already_exists" ? t("auth.alreadyExists") : error.message };
  }
  await keepLocale();

  // Email confirmation disabled in Supabase → we already have a session.
  if (data.session) {
    await recordPresence(supabase, "signup");
    redirect(next);
  }

  return { success: t("auth.checkEmail") };
}

/** "Forgot password": emails a link that signs the person in and opens /new-password. */
export async function sendPasswordReset(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const email = str(formData, "email");
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: t("auth.enterEmail") };
  const origin = process.env.NEXT_PUBLIC_SITE_URL ? SITE_URL : ((await headers()).get("origin") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent("/new-password")}`,
  });
  if (error) {
    console.error("Password reset email failed:", error.message);
    if (error.status === 429) return { error: t("auth.resetTooMany") };
    if (!error.status || error.status >= 500) return { error: t("common.errorGeneric") };
  }
  await keepLocale();
  // The same answer whether or not the address has an account.
  return { success: t("auth.resetSent", { email }) };
}

/**
 * "Continue with Google": sends the browser to Google through Supabase, which
 * returns to /auth/confirm with a one-time code (PKCE; the verifier is kept in a cookie).
 */
export async function signInWithGoogle(formData: FormData) {
  await keepLocale();
  const next = sitePath(str(formData, "next"));
  const origin = process.env.NEXT_PUBLIC_SITE_URL ? SITE_URL : ((await headers()).get("origin") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/confirm${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) redirect(`${localePath("/login", (await getI18n()).locale)}?error=oauth`);
  redirect(data.url);
}
