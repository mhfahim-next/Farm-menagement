import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Avatar, Card, Icon, IconButton, List, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OfflineNote } from "@/components/offline-note";
import { SyncBar } from "@/components/sync-bar";
import { useCached } from "@/lib/cache";
import { fetchToday, isManager, isStaff, useFlocks } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { todayStatus } from "@/lib/entry-helpers";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { RADIUS } from "@/lib/theme";
import { usePull } from "@/components/pull";

type Tile = { key: string; icon: string; label: string; hint?: string; pending?: boolean; go: () => void; testID: string };

/** "What do you want to write?": one big tile per kind of record, and what is still to do today. */
export default function Entry() {
  const { t } = usePrefs();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { current } = useSession();
  const farm = current?.farm;
  const dairy = Boolean(farm?.has_dairy);
  const birds = Boolean(farm?.has_layer || farm?.has_broiler);
  const animals = Boolean(farm?.has_dairy || farm?.has_fattening || farm?.has_goat);
  const breeds = Boolean(farm?.has_dairy || farm?.has_goat);
  const day = farmToday();
  const { data: flocks } = useFlocks(birds ? farm?.id : undefined);
  const { data, offline, reload } = useCached(farm ? `today.${farm.id}.${day}.${Number(dairy)}${Number(birds)}` : null, () => fetchToday(farm!.id, day, dairy, birds));
  const pull = usePull(reload);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  if (!farm || !current) return null;
  const vet = current.role === "vet";
  const staff = isStaff(current.role);
  const status = todayStatus(data?.sessions ?? [], data?.flocks ?? [], (flocks ?? []).map((f) => f.id), dairy);

  const flockName = (id: string) => (flocks ?? []).find((x) => x.id === id)?.name ?? "";
  const daily: (Tile & { status: { key: string; icon: string; label: string; done: boolean; testID: string }[] })[] = [
    ...(dairy && staff
      ? [
          {
            key: "milk",
            icon: "cup-water",
            label: t("hub.milk"),
            hint: t("hub.milkHint"),
            pending: status.milkPending,
            go: () => router.push({ pathname: "/entry/milk", params: status.milk.find((m) => !m.done) ? { session: status.milk.find((m) => !m.done)!.session } : {} }),
            testID: "entry-milk",
            status: status.milk.map((m) => ({
              key: m.session,
              icon: m.session === "morning" ? "weather-sunset-up" : "weather-night",
              label: t(m.session === "morning" ? "hub.milkMorning" : "hub.milkEvening"),
              done: m.done,
              testID: `status-milk-${m.session}`,
            })),
          },
        ]
      : []),
    ...(birds && staff
      ? [
          {
            key: "birds",
            icon: "egg-outline",
            label: t("hub.birds"),
            hint: t("hub.birdsHint"),
            pending: status.flocksPending,
            go: () => router.push("/entry/birds"),
            testID: "entry-birds",
            status: status.flocks.map((f) => ({ key: f.id, icon: "egg-outline", label: flockName(f.id), done: f.done, testID: `status-flock-${flockName(f.id) || f.id}` })),
          },
        ]
      : []),
  ];
  const tiles: Tile[] = [
    ...(animals
      ? [
          { key: "health", icon: "needle", label: t("hub.vaccine"), hint: t("hub.vaccineHint"), go: () => router.push({ pathname: "/record/health", params: { type: "vaccination" } }), testID: "quick-health" },
          { key: "deworm", icon: "pill", label: t("hub.deworm"), hint: t("hub.dewormHint"), go: () => router.push({ pathname: "/record/health", params: { type: "deworming" } }), testID: "quick-deworm" },
          { key: "treatment", icon: "medical-bag", label: t("hub.treatment"), hint: t("hub.treatmentHint"), go: () => router.push({ pathname: "/record/health", params: { type: "treatment" } }), testID: "quick-treatment" },
        ]
      : []),
    ...(breeds ? [{ key: "breeding", icon: "heart-pulse", label: t("rec.breedingTitle"), hint: t("hub.breedingHint"), go: () => router.push("/record/breeding"), testID: "quick-breeding" }] : []),
    ...(birds && staff ? [{ key: "flockHealth", icon: "shield-plus-outline", label: t("hub.flockHealth"), hint: t("hub.flockHealthHint"), go: () => router.push("/record/flock-health"), testID: "quick-flock-health" }] : []),
    ...(staff ? [{ key: "sale", icon: "cart-outline", label: t("sale.newSale"), hint: t("hub.saleHint"), go: () => router.push("/record/sale"), testID: "quick-sale" }] : []),
    ...(staff ? [{ key: "expense", icon: "cash-minus", label: t("txn.short"), hint: t("hub.expenseHint"), go: () => router.push("/record/expense"), testID: "quick-expense" }] : []),
  ];
  const other: Tile[] = [
    ...(staff ? [{ key: "stock", icon: "warehouse", label: t("hub.stock"), hint: t("hub.stockHint"), go: () => router.push("/stock"), testID: "quick-stock" }] : []),
    ...(isManager(current.role) ? [{ key: "attendance", icon: "calendar-check-outline", label: t("staff.attendance"), hint: t("hub.attendanceHint"), go: () => router.push("/staff/attendance"), testID: "quick-attendance" }] : []),
    { key: "tools", icon: "calculator-variant-outline", label: t("tools.title"), hint: t("tools.menuHint"), go: () => router.push("/tools"), testID: "quick-tools" },
  ];

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="entry">
      <ScrollView refreshControl={pull} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
        <View style={styles.inner}>
          <Text variant="headlineSmall" accessibilityRole="header">
            {t("hub.title")}
          </Text>
          <SyncBar />
          {offline && <OfflineNote />}
          {vet && (
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {t("appr.vetNote")}
            </Text>
          )}

          {daily.length > 0 && (
            <>
              <Text variant="titleSmall" style={[styles.heading, { color: theme.colors.onSurfaceVariant }]}>
                {t("hub.daily")}
              </Text>
              {daily.map((d) => (
                <Pressable
                  key={d.key}
                  onPress={d.go}
                  accessibilityRole="button"
                  accessibilityLabel={`${d.label}${d.pending ? `: ${t("hub.pending")}` : ""}`}
                  testID={d.testID}
                  style={({ pressed }) => [
                    styles.hero,
                    { backgroundColor: d.pending ? theme.colors.primaryContainer : theme.colors.elevation.level2, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <View style={styles.heroTop}>
                    <View style={[styles.heroIcon, { backgroundColor: d.pending ? theme.colors.primary : theme.colors.primaryContainer }]}>
                      <Icon source={d.icon} size={30} color={d.pending ? theme.colors.onPrimary : theme.colors.onPrimaryContainer} />
                    </View>
                    <View style={styles.flex}>
                      <Text variant="titleLarge">{d.label}</Text>
                      <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={2}>
                        {d.hint}
                      </Text>
                    </View>
                    <Icon source="chevron-right" size={28} color={theme.colors.onSurfaceVariant} />
                  </View>
                  {d.status.length > 0 && (
                    <View style={styles.statusRow} testID={d.key === "milk" ? "today-status" : undefined}>
                      {d.status.map((x) => (
                        <Status key={x.key} done={x.done} icon={x.icon} label={x.label} testID={x.testID} />
                      ))}
                    </View>
                  )}
                  {d.pending ? <View style={[styles.dot, { backgroundColor: theme.colors.error }]} testID={`${d.testID}-pending`} /> : null}
                </Pressable>
              ))}
            </>
          )}

          {staff && (
            <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.secondaryContainer }]} onPress={() => router.push("/assistant")} testID="open-assistant">
              <Card.Title
                title={t("ai.title")}
                subtitle={t("ai.menuHint")}
                subtitleNumberOfLines={2}
                left={(p) => <Avatar.Icon {...p} icon="microphone-message" />}
                right={(p) => <IconButton {...p} icon="chevron-right" onPress={() => router.push("/assistant")} accessibilityLabel={t("ai.open")} />}
              />
            </Card>
          )}

          {tiles.length === 0 && daily.length === 0 ? (
            <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: "center", marginTop: 24 }}>{t("entry.nothingKept")}</Text>
          ) : (
            tiles.length > 0 && (
              <>
                <Text variant="titleSmall" style={[styles.heading, { color: theme.colors.onSurfaceVariant }]}>
                  {t("hub.records")}
                </Text>
                <View style={styles.grid}>
                  {tiles.map((tile) => (
                    <Pressable
                      key={tile.key}
                      onPress={tile.go}
                      accessibilityRole="button"
                      accessibilityLabel={tile.label}
                      testID={tile.testID}
                      style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? theme.colors.secondaryContainer : theme.colors.elevation.level1, borderColor: theme.colors.outlineVariant }]}
                    >
                      <View style={[styles.icon, { backgroundColor: theme.colors.primaryContainer }]}>
                        <Icon source={tile.icon} size={26} color={theme.colors.onPrimaryContainer} />
                      </View>
                      <Text variant="titleMedium" numberOfLines={2}>
                        {tile.label}
                      </Text>
                      {tile.hint ? (
                        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={2}>
                          {tile.hint}
                        </Text>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              </>
            )
          )}

          {other.length > 0 && (
            <>
              <Text variant="titleSmall" style={[styles.heading, { color: theme.colors.onSurfaceVariant }]}>
                {t("hub.other")}
              </Text>
              <View style={[styles.list, { backgroundColor: theme.colors.elevation.level1 }]}>
                {other.map((o) => (
                  <List.Item
                    key={o.key}
                    title={o.label}
                    description={o.hint}
                    onPress={o.go}
                    left={(p) => <List.Icon {...p} icon={o.icon} />}
                    right={(p) => <List.Icon {...p} icon="chevron-right" />}
                    testID={o.testID}
                  />
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Status({ done, icon, label, testID }: { done: boolean; icon: string; label: string; testID: string }) {
  const theme = useTheme();
  const { t } = usePrefs();
  return (
    <View style={[styles.status, { backgroundColor: done ? theme.colors.primaryContainer : theme.colors.surface, borderColor: done ? "transparent" : theme.colors.outline }]} testID={testID}>
      <Icon source={icon} size={18} color={done ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant} />
      <Text variant="labelLarge" numberOfLines={1} style={{ color: done ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant, maxWidth: 140 }}>
        {label}
      </Text>
      <Icon source={done ? "check-circle" : "clock-outline"} size={18} color={done ? theme.colors.primary : theme.colors.onSurfaceVariant} />
      <Text variant="labelMedium" style={{ color: done ? theme.colors.onPrimaryContainer : theme.colors.error }}>
        {done ? t("hub.doneShort") : t("hub.pendingShort")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 12 },
  heading: { marginTop: 8 },
  card: { borderRadius: RADIUS.lg },
  hero: { borderRadius: RADIUS.lg, padding: 16, gap: 12 },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 16 },
  heroIcon: { width: 56, height: 56, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center" },
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  status: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, minHeight: 36, borderRadius: 999, borderWidth: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tile: { flexGrow: 1, flexBasis: "45%", minHeight: 124, borderRadius: RADIUS.lg, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 8 },
  icon: { width: 48, height: 48, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center" },
  list: { borderRadius: RADIUS.md, overflow: "hidden" },
  dot: { position: "absolute", top: 10, right: 10, width: 10, height: 10, borderRadius: 5 },
});
