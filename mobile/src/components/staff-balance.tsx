import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { usePrefs } from "@/lib/prefs";

/** A worker's running account: red "Due ৳…" (farm owes), amber "Advance ৳…" (worker owes), green when settled. */
export function balanceText(balance: number, t: ReturnType<typeof usePrefs>["t"], money: (n: number) => string) {
  if (balance > 0) return t("staff.dueAmount", { amount: money(balance) });
  if (balance < 0) return t("staff.advanceAmount", { amount: money(-balance) });
  return t("staff.settled");
}

export function useBalanceColors() {
  const theme = useTheme();
  return (balance: number) =>
    balance > 0
      ? { bg: theme.colors.errorContainer, fg: theme.colors.onErrorContainer }
      : balance < 0
        ? { bg: theme.dark ? "#4a3500" : "#fdeccb", fg: theme.dark ? "#ffd27a" : "#7a4b00" }
        : { bg: theme.colors.secondaryContainer, fg: theme.colors.onSecondaryContainer };
}

export function StaffBalance({ balance, currency, testID }: { balance: number; currency: string; testID?: string }) {
  const { t, money } = usePrefs();
  const colors = useBalanceColors()(balance);
  return (
    <View style={[styles.pill, { backgroundColor: colors.bg }]} testID={testID}>
      <Text variant="labelMedium" style={{ color: colors.fg }}>
        {balanceText(balance, t, (n) => money(n, currency))}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "center" },
});
