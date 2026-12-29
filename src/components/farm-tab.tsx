"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import { useI18n } from "./i18n-provider";

/** The farm chosen for the whole browser (the farm switcher's cookie). */
const chosenFarm = () => document.cookie.split("; ").find((x) => x.startsWith("farm_id="))?.slice("farm_id=".length) ?? "";

const Tab = createContext<string | null>(null);

/** Remembers which farm was chosen when this tab's pages were made. */
export function FarmTabProvider({ chosen, children }: { chosen: string; children: ReactNode }) {
  return <Tab.Provider value={chosen}>{children}</Tab.Provider>;
}

/**
 * The server saves into the farm chosen last, in any tab. So before a form is
 * sent: did another tab switch farms after this page was made? Then returns
 * the message to show in place of saving into the wrong farm.
 */
export function useFarmChanged() {
  const chosen = useContext(Tab);
  const { t } = useI18n();
  return useCallback(() => (chosen !== null && chosenFarm() !== chosen ? t("offline.otherTabFarm") : null), [chosen, t]);
}
