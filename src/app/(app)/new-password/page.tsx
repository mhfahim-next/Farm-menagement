import type { Metadata } from "next";
import { changePassword } from "@/app/(app)/dashboard/profile/actions";
import { ActionForm } from "@/components/action-form";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, Field, Input } from "@/components/ui";
import { getProfile, requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("auth.newPasswordTitle"), robots: { index: false, follow: false } };
}

/** Where the "forgot password" email leads: choose a new password (the link has signed the person in). */
export default async function NewPasswordPage() {
  const user = await requireUser();
  const [profile, { t }] = await Promise.all([getProfile(), getI18n()]);
  const home = profile?.account_type === "doctor" ? "/doctor" : "/dashboard";

  return (
    <div className="flex flex-1 flex-col items-center bg-gradient-to-b from-emerald-50 to-stone-50 px-4 py-12">
      <div className="absolute right-4 top-4 flex items-center gap-2">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
      <div className="mb-8">
        <Logo href={home} />
      </div>
      <div className="w-full max-w-sm">
        <h1 className="text-xl font-bold">{t("auth.newPasswordTitle")}</h1>
        <p className="mb-6 mt-1 text-sm text-stone-500">{user.email}</p>
        <Card>
          <ActionForm action={changePassword} submitLabel={t("profile.updatePassword")} fullWidthSubmit successHref={home}>
            <Field label={t("profile.newPassword")} hint={t("auth.passwordHint")}>
              <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
            </Field>
            <Field label={t("profile.confirmPassword")}>
              <Input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
