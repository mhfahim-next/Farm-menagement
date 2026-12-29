import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ActionForm } from "@/components/action-form";
import { Field, Input } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { sendPasswordReset } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("auth.forgotTitle"), description: t("auth.forgotBody"), robots: { index: false, follow: true }, alternates: { canonical: "/forgot" } };
}

/** Sends the email whose link opens /new-password. */
export default async function ForgotPage() {
  const { t } = await getI18n();
  return (
    <>
      <h1 className="text-xl font-bold">{t("auth.forgotTitle")}</h1>
      <p className="mb-6 mt-1 text-sm text-stone-500">{t("auth.forgotBody")}</p>
      <ActionForm action={sendPasswordReset} submitLabel={t("auth.forgotSubmit")} fullWidthSubmit>
        <Field label={t("common.email")}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
      </ActionForm>
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          ← {t("auth.backToLogin")}
        </Link>
      </p>
    </>
  );
}
