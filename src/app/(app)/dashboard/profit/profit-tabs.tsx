import { LinkTabs } from "@/components/link-tabs";
import type { FarmContext } from "@/lib/auth";
import { profitTabKey } from "@/lib/finance";
import type { I18n } from "@/lib/i18n/core";
import { keepsAnimals } from "@/lib/modules";

/** Per litre (or egg) and per animal, for farms that see both. */
export function ProfitTabs({ farm, t, active }: { farm: FarmContext["farm"]; t: I18n["t"]; active: "unit" | "animals" }) {
  if (!keepsAnimals(farm) || farm.show_animal_profit === false) return null;
  return (
    <div className="mb-5">
      <LinkTabs
        label={t("nav.profit")}
        tabs={[
          { href: "/dashboard/profit", label: t(profitTabKey(farm)), active: active === "unit" },
          { href: "/dashboard/profit/animals", label: t("profit.tabAnimals"), active: active === "animals" },
        ]}
      />
    </div>
  );
}
