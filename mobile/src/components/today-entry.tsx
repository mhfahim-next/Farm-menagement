import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text, useTheme } from "react-native-paper";
import { todayStatus } from "@/lib/entry-helpers";
import type { Flock, Today } from "@/lib/data";
import { usePrefs } from "@/lib/prefs";
import { RADIUS } from "@/lib/theme";

/**
 * Today's milkings and egg logs as big buttons: written ones are ticked,
 * the rest open the sheet straight away (no detour through the Entry tab).
 */
export function TodayEntry({ today, flocks, dairy, layer }: { today: Today | null; flocks: Flock[]; dairy: boolean; layer: boolean }) {
  const { t, n } = usePrefs();
  const status = todayStatus(today?.sessions ?? [], today?.flocks ?? [], flocks.map((f) => f.id), dairy);
  const rows: { key: string; icon: string; label: string; done: boolean; go: () => void }[] = [
    ...status.milk.map((m) => ({
      key: `milk-${m.session}`,
      icon: m.session === "morning" ? "weather-sunset-up" : "weather-night",
      label: t(m.session === "morning" ? "hub.milkMorning" : "hub.milkEvening"),
      done: m.done,
      go: () => router.push({ pathname: "/entry/milk", params: { session: m.session } }),
    })),
    ...(layer && status.flocks.length > 0
      ? [
          {
            key: "eggs",
            icon: "egg-outline",
            label: t("home.eggsN", { done: n(status.flocks.filter((f) => f.done).length), all: n(status.flocks.length) }),
            done: !status.flocksPending,
            go: () => router.push("/entry/birds"),
          },
        ]
      : []),
  ];
  if (!rows.length) return null;
  return (
    <View style={styles.box} testID="home-today-entry">
      <Text variant="titleMedium">{t("home.todayEntry")}</Text>
      {rows.map(({ key, ...r }) => (
        <EntryRow key={key} {...r} testID={`home-entry-${key}`} />
      ))}
    </View>
  );
}

function EntryRow({ icon, label, done, go, testID }: { icon: string; label: string; done: boolean; go: () => void; testID: string }) {
  const theme = useTheme();
  const { t } = usePrefs();
  const fg = done ? theme.colors.onSurfaceVariant : theme.colors.onPrimary;
  return (
    <Pressable
      onPress={go}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${done ? t("home.written") : t("home.tapToWrite")}`}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: done ? theme.colors.elevation.level2 : theme.colors.primary,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: done ? theme.colors.primaryContainer : "rgba(255,255,255,0.18)" }]}>
        <Icon source={icon} size={24} color={done ? theme.colors.onPrimaryContainer : theme.colors.onPrimary} />
      </View>
      <View style={styles.flex}>
        <Text variant="titleMedium" style={{ color: done ? theme.colors.onSurface : theme.colors.onPrimary }} numberOfLines={1}>
          {label}
        </Text>
        <Text variant="bodySmall" style={{ color: fg }} numberOfLines={1}>
          {done ? t("home.written") : t("home.tapToWrite")}
        </Text>
      </View>
      <Icon source={done ? "check-circle" : "chevron-right"} size={26} color={done ? theme.colors.primary : theme.colors.onPrimary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 12, paddingVertical: 10, borderRadius: RADIUS.md },
  icon: { width: 44, height: 44, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" },
});
