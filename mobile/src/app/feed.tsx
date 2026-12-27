import { router, useFocusEffect, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Chip, Divider, Icon, Text, useTheme } from "react-native-paper";
import { FeedStockCard } from "@/components/feed-stock-card";
import { FormError } from "@/components/form-error";
import { OfflineNote } from "@/components/offline-note";
import { useCached } from "@/lib/cache";
import { farmToday } from "@/lib/dates";
import { siteLink } from "@/lib/env";
import type { FeedPlan, FeedRule } from "@/lib/feed-plan";
import { fetchFeed } from "@/lib/herd-data";
import type { MessageKey } from "@/lib/i18n/en";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { warnColor } from "@/lib/theme";

/** Today's feed for every animal, by the farm's own rule (the rule is changed on the website). */
export default function Feed() {
  const { t, n } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const farm = current?.farm;
  const day = farmToday();
  const { data, offline, error, reload } = useCached(farm ? `feed.${farm.id}.${day}` : null, () => fetchFeed(farm!.id, day));
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));
  const kg = (v: number) => t("feed.kg", { n: n(v, 1) });
  const manager = current?.role === "owner" || current?.role === "manager";

  const summary = (rule: FeedRule) => {
    const parts: string[] = [];
    if (rule.maintPer100 > 0) parts.push(t("feed.sum.per100", { kg: n(rule.maintPer100, 2) }));
    if (rule.maintFixed > 0) parts.push(t("feed.sum.fixed", { kg: n(rule.maintFixed, 2) }));
    if (rule.firstLitres > 0) parts.push(t("feed.sum.first", { l: n(rule.firstLitres, 1), kg: n(rule.firstKg, 1) }));
    parts.push(t(rule.firstLitres > 0 ? "feed.sum.thenPer" : "feed.sum.per", { l: n(rule.litresPerKg, 1) }));
    return `${parts.join(" + ")} · ${t("feed.sum.max", { kg: n(rule.maxKg, 1) })}`;
  };
  const kind = (p: FeedPlan, daysToCalving: number | null) =>
    t(`feed.kind.${p.kind}` as MessageKey) +
    (p.kind === "milking" ? ` · ${n(p.milkL, 1)} L` : "") +
    (p.closeUp && daysToCalving != null ? ` · ${t("feed.calvesIn", { n: n(daysToCalving) })}` : "");
  const rows = data?.rows ?? [];
  const guessed = rows.filter((r) => r.plan.weightGuessed).length;

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="feed">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={t("feed.title")} />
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
          {data && rows.length > 0 && (
            <>
              <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant, marginBottom: 6 }}>
                {t("feed.today")}
              </Text>
              <View style={styles.stats}>
                {[
                  { icon: "grain", label: t("feed.concentrate"), value: kg(data.totals.concentrateKg) },
                  { icon: "grass", label: t("feed.green"), value: kg(data.totals.greenKg) },
                  { icon: "barley", label: t("feed.straw"), value: kg(data.totals.strawKg) },
                  { icon: "water-outline", label: t("feed.water"), value: t("feed.litres", { n: n(data.totals.waterL) }) },
                ].map((s) => (
                  <View key={s.label} style={[styles.stat, { backgroundColor: theme.colors.elevation.level1 }]}>
                    <Icon source={s.icon} size={20} color={theme.colors.primary} />
                    <Text variant="titleMedium" style={{ fontWeight: "700" }}>
                      {s.value}
                    </Text>
                    <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {s.label}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}
          {data && rows.length === 0 && (
            <View style={styles.empty}>
              <Icon source="cow" size={48} color={theme.colors.onSurfaceVariant} />
              <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: "center" }}>{t("feed.empty")}</Text>
            </View>
          )}
          {rows.length > 0 && (
            <Text variant="titleSmall" style={styles.heading}>
              {t("feed.listTitle")}
            </Text>
          )}
          {rows.map((r, i) => (
            <View key={r.id}>
              {i > 0 && <Divider />}
              <Pressable onPress={() => router.push(`/animal/${r.id}` as Href)} android_ripple={{ color: theme.colors.surfaceVariant }} style={styles.row} testID="feed-row">
                <View style={styles.line}>
                  <View style={styles.flex}>
                    <Text variant="titleMedium" numberOfLines={1} style={{ color: theme.colors.primary }}>
                      {r.tag_number}
                      {r.name ? ` · ${r.name}` : ""}
                    </Text>
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {kind(r.plan, r.daysToCalving)} · {n(r.plan.weightKg)} {t("feed.kgShort")}
                      {r.plan.weightGuessed ? ` (${t("feed.guess")})` : ""}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text variant="titleMedium" style={{ fontWeight: "700" }}>
                      {kg(r.plan.concentrateKg)}
                    </Text>
                    <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                      {t("feed.concentrate")}
                    </Text>
                  </View>
                </View>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 2 }}>
                  {t("feed.meals", { n: n(r.plan.concentrateKg / 2, 1) })}
                </Text>
                <View style={styles.chips}>
                  {r.plan.capped && (
                    <Chip compact textStyle={{ fontSize: 12, color: theme.colors.error }}>
                      {t("feed.capped")}
                    </Chip>
                  )}
                  <Chip compact icon="grass" textStyle={{ fontSize: 12 }}>
                    {kg(r.plan.greenKg)}
                  </Chip>
                  <Chip compact icon="barley" textStyle={{ fontSize: 12 }}>
                    {kg(r.plan.strawKg)}
                  </Chip>
                  <Chip compact icon="water-outline" textStyle={{ fontSize: 12 }}>
                    {t("feed.litres", { n: n(r.plan.waterL) })}
                  </Chip>
                </View>
              </Pressable>
            </View>
          ))}
          {guessed > 0 && (
            <Text variant="bodySmall" style={[styles.note, { color: warnColor(theme) }]}>
              {t("feed.guessNote", { n: n(guessed) })}
            </Text>
          )}
          {data && rows.length > 0 && (
            <View style={[styles.month, { backgroundColor: theme.colors.elevation.level1 }]}>
              <Text variant="titleSmall">{t("feed.monthTitle")}</Text>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {t("feed.monthDesc")}
              </Text>
              {[
                [t("feed.concentrate"), data.totals.concentrateKg * 30],
                [t("feed.green"), data.totals.greenKg * 30],
                [t("feed.straw"), data.totals.strawKg * 30],
              ].map(([label, v]) => (
                <View key={label as string} style={styles.line}>
                  <Text>{label}</Text>
                  <Text style={{ fontWeight: "700" }}>{t("feed.kg", { n: n(Math.round(v as number)) })}</Text>
                </View>
              ))}
            </View>
          )}
          {/* Doctors have no access to the stock. */}
          {data && rows.length > 0 && farm && current?.role !== "vet" && <FeedStockCard farmId={farm.id} day={day} totals={data.totals} role={current?.role} />}
          {data && (
            <View style={styles.rule}>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {t("feed.ruleNow")}: {summary(data.rule)}
              </Text>
              {manager && (
                <Button mode="text" compact icon="open-in-new" onPress={() => WebBrowser.openBrowserAsync(siteLink("/dashboard/feed"))} testID="feed-edit-web">
                  {t("feed.editOnWeb")}
                </Button>
              )}
            </View>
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
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  stat: { flexGrow: 1, flexBasis: "45%", alignItems: "center", gap: 2, borderRadius: 12, paddingVertical: 10 },
  empty: { alignItems: "center", gap: 10, marginTop: 40, paddingHorizontal: 24 },
  heading: { marginTop: 4, marginBottom: 2, paddingHorizontal: 4 },
  row: { paddingVertical: 12, paddingHorizontal: 4 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  note: { marginTop: 10, paddingHorizontal: 4 },
  month: { marginTop: 16, borderRadius: 12, padding: 12, gap: 6 },
  rule: { marginTop: 12, paddingHorizontal: 4, gap: 4, alignItems: "flex-start" },
});
