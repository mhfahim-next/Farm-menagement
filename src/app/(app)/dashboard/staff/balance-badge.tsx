import { Badge } from "@/components/ui";
import type { I18n } from "@/lib/i18n/core";

/** A worker's running account: red "Due ৳…" (farm owes), amber "Advance ৳…" (worker owes), green when settled. */
export function BalanceBadge({ balance, money, t }: { balance: number; money: (n: number) => string; t: I18n["t"] }) {
  if (balance > 0) return <Badge tone="red">{t("staff.dueAmount", { amount: money(balance) })}</Badge>;
  if (balance < 0) return <Badge tone="amber">{t("staff.advanceAmount", { amount: money(-balance) })}</Badge>;
  return <Badge tone="green">{t("staff.settled")}</Badge>;
}
