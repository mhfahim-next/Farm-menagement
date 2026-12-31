import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ButtonLink, PageHeader } from "@/components/ui";
import { MANAGERS, requireRole, STAFF } from "@/lib/auth";
import { cashStart } from "@/lib/cash";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("money.other") };
}

/** Everything about money that is not a sale, an expense or a due coming in. */
export default async function OtherMoneyPage() {
  const ctx = await requireRole(STAFF);
  const { t } = await getI18n();
  const start = await cashStart(ctx);
  const rows = [
    { href: "/dashboard/finance/new?type=income", icon: "💰", key: "income" },
    { href: "/dashboard/inventory/suppliers/pay", icon: "🏪", key: "supplier" },
    ...(MANAGERS.includes(ctx.role) ? [{ href: "/dashboard/staff", icon: "👷", key: "salary" } as const] : []),
    ...(start
      ? ([
          { href: "/dashboard/finance/cash", icon: "🏠", key: "owner" },
          { href: "/dashboard/finance/cash?kind=deposit", icon: "🏦", key: "bank" },
          { href: "/dashboard/finance/cash#count", icon: "🧮", key: "count" },
        ] as const)
      : start === null
        ? ([{ href: "/dashboard/finance/cash", icon: "🧮", key: "start" }] as const)
        : []),
  ] as const;

  return (
    <>
      <PageHeader title={t("money.other")} description={t("money.otherDesc")} action={<ButtonLink href="/dashboard/finance" variant="secondary">{t("common.back")}</ButtonLink>} />
      <ul className="max-w-xl divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white shadow-sm">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-stone-50">
              <span aria-hidden className="text-2xl">{r.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-stone-900">{t(`money.to.${r.key}`)}</span>
                <span className="block text-sm text-stone-500">{t(`money.toHint.${r.key}`)}</span>
              </span>
              <span aria-hidden className="text-stone-400">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
