import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Chip, Divider, Icon, ProgressBar, Text, useTheme } from "react-native-paper";
import { semantic } from "@/lib/theme";
import { FormError } from "@/components/form-error";
import { OfflineNote } from "@/components/offline-note";
import { useCached } from "@/lib/cache";
import { useOptions } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { fetchPregnancy } from "@/lib/herd-data";
import { optionLabel } from "@/lib/options";
import { DUE_SOON_DAYS, type PregnancyProgress, type PregnancyStage } from "@/lib/pregnancy";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";

/** Which animals are pregnant, how many days along, and when each is due (as on the website). */
export default function Pregnancy() {
  const { t, n, date, locale } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const farm = current?.farm;
  const options = useOptions();
  const day = farmToday();
  const { data, offline, error, reload } = useCached(farm ? `pregnancy.${farm.id}.${day}` : null, () => fetchPregnancy(farm!.id, day));
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));

  const tone: Record<PregnancyStage, string> = {
    early: theme.colors.outline,
    mid: semantic(theme).info,
    late: theme.colors.primary,
    due_soon: semantic(theme).warn,
    overdue: theme.colors.error,
  };
  const left = (p: PregnancyProgress) =>
    p.daysLeft > 1
      ? t("pregnancy.daysLeft", { n: p.daysLeft })
      : p.daysLeft === 1
        ? t("pregnancy.dueTomorrow")
        : p.daysLeft === 0
          ? t("pregnancy.dueToday")
          : p.daysLeft === -1
            ? t("pregnancy.overdueOne")
            : t("pregnancy.overdueBy", { n: -p.daysLeft });
  const board = data?.board ?? [];
  const dueSoon = board.filter((c) => c.pregnancy.daysLeft >= 0 && c.pregnancy.daysLeft <= DUE_SOON_DAYS).length;
  const overdue = board.filter((c) => c.pregnancy.daysLeft < 0).length;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="pregnancy">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={t("pregnancy.title")} />
        <Appbar.Action icon="plus" onPress={() => router.push("/record/breeding")} accessibilityLabel={t("rec.breedingTitle")} testID="pregnancy-add" />
      </Appbar.Header>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await reload();
              setRefreshing(false);
            }}
            colors={[theme.colors.primary]}
          />
        }
      >
        <View style={styles.inner}>
          {offline && <OfflineNote />}
          {error && !data && <FormError message={t("common.error")} detail={error} />}
          {data && (
            <View style={styles.stats}>
              {[
                { label: t("pregnancy.statPregnant"), value: board.length, color: theme.colors.primary },
                { label: t("pregnancy.statDueSoon", { n: DUE_SOON_DAYS }), value: dueSoon, color: tone.due_soon },
                { label: t("pregnancy.statOverdue"), value: overdue, color: overdue ? theme.colors.error : theme.colors.onSurfaceVariant },
              ].map((s) => (
                <View key={s.label} style={[styles.stat, { backgroundColor: theme.colors.elevation.level1 }]}>
                  <Text variant="headlineSmall" style={{ color: s.color, fontWeight: "700" }}>
                    {n(s.value)}
                  </Text>
                  <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant, textAlign: "center" }}>
                    {s.label}
                  </Text>
                </View>
              ))}
            </View>
          )}
          {data && board.length === 0 && (
            <View style={styles.empty}>
              <Icon source="heart-outline" size={48} color={theme.colors.onSurfaceVariant} />
              <Text variant="titleMedium" style={{ textAlign: "center" }}>
                {t("pregnancy.emptyTitle")}
              </Text>
              <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: "center" }}>{t("pregnancy.emptyBody")}</Text>
            </View>
          )}
          {board.map((c, i) => {
            const p = c.pregnancy;
            const leftColor = p.daysLeft < 0 ? theme.colors.error : p.daysLeft <= DUE_SOON_DAYS ? tone.due_soon : theme.colors.onSurface;
            return (
              <View key={c.id}>
                {i > 0 && <Divider />}
                <Pressable onPress={() => router.push(`/animal/${c.id}` as Href)} android_ripple={{ color: theme.colors.surfaceVariant }} style={styles.row} testID={`preg-${c.id}`}>
                  <View style={styles.line}>
                    <View style={styles.flex}>
                      <Text variant="titleMedium" numberOfLines={1} style={{ color: theme.colors.primary }}>
                        {c.tag_number}
                        {c.name ? ` · ${c.name}` : ""}
                      </Text>
                      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                        {optionLabel(options, "cattle_category", c.category, locale)} · {t("pregnancy.trimester", { n: p.trimester })}
                      </Text>
                    </View>
                    <Chip compact textStyle={{ color: tone[p.stage], fontSize: 12 }} style={{ backgroundColor: theme.colors.elevation.level2 }}>
                      {t(`pregnancy.stage.${p.stage}`)}
                    </Chip>
                  </View>
                  <View style={[styles.line, { marginTop: 6 }]}>
                    <Text variant="titleLarge" style={{ fontWeight: "700" }}>
                      {p.daysPregnant === 1 ? t("pregnancy.oneDay") : t("pregnancy.days", { n: p.daysPregnant })}
                      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, fontWeight: "400" }}>
                        {"  "}
                        {t("pregnancy.monthsDays", { m: Math.floor(p.daysPregnant / 30), d: p.daysPregnant % 30 })}
                      </Text>
                    </Text>
                    <Text variant="bodyMedium" style={{ color: leftColor, fontWeight: "600" }}>
                      {left(p)}
                    </Text>
                  </View>
                  <ProgressBar progress={p.percent / 100} color={tone[p.stage]} style={styles.bar} />
                  <View style={styles.line}>
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {t("pregnancy.serviceOn", { date: date(p.serviceDate) })}
                    </Text>
                    <Text variant="bodySmall" style={{ fontWeight: "600" }}>
                      {t("pregnancy.dueOn", { date: date(p.expectedCalving) })}
                    </Text>
                  </View>
                  {c.status.dryOffDue && p.daysLeft >= 0 && (
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {t("pregnancy.dryOffOn", { date: date(c.status.dryOffDue) })}
                    </Text>
                  )}
                </Pressable>
              </View>
            );
          })}
          {data && board.length > 0 && (
            <Text variant="bodySmall" style={[styles.note, { color: theme.colors.onSurfaceVariant }]}>
              {t("pregnancy.listDesc", { cow: data.cowGestation, goat: data.goatGestation })}
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 12, paddingBottom: 40 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center" },
  stats: { flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: { flex: 1, alignItems: "center", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 4 },
  empty: { alignItems: "center", gap: 10, marginTop: 40, paddingHorizontal: 24 },
  row: { paddingVertical: 12, paddingHorizontal: 4, gap: 2 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  bar: { height: 6, borderRadius: 3, marginVertical: 6 },
  note: { marginTop: 12, paddingHorizontal: 4 },
});
