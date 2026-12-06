import { StyleSheet, View } from "react-native";
import { Card, Icon, Text, useTheme } from "react-native-paper";
import { useCached } from "@/lib/cache";
import { fetchDaily } from "@/lib/data";
import { usePrefs } from "@/lib/prefs";
import { addDays } from "@/lib/records";
import { dailySeries } from "@/lib/report";
import { RADIUS, semantic } from "@/lib/theme";
import { weekChange } from "@/lib/trend";
import { Skeleton } from "./motion";

/** Milk and eggs over the last 7 days as small bar charts, with the change from the week before. */
export function WeekTrend({ farmId, today, dairy, layer }: { farmId: string; today: string; dairy: boolean; layer: boolean }) {
  const { t } = usePrefs();
  const theme = useTheme();
  const from = addDays(today, -13);
  const daily = useCached(dairy || layer ? `daily14.${farmId}.${today}.${Number(dairy)}${Number(layer)}` : null, () => fetchDaily(farmId, from, today, dairy, layer));
  if (!dairy && !layer) return null;
  const milk = dailySeries(daily.data?.milk ?? [], from, today, (r) => r.record_date, (r) => r.quantity_liters);
  const eggs = dailySeries(daily.data?.eggs ?? [], from, today, (r) => r.log_date, (r) => r.eggs_collected);
  return (
    <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]} testID="week-trend">
      <Card.Content style={styles.body}>
        <Text variant="titleMedium">{t("home.week")}</Text>
        {!daily.data ? (
          <Skeleton height={64} />
        ) : (
          <>
            {dairy && <Spark series={milk} icon="water-outline" label={(n) => t("home.weekMilk", { n })} testID="trend-milk" />}
            {layer && <Spark series={eggs} icon="egg-outline" label={(n) => t("home.weekEggs", { n })} testID="trend-eggs" />}
          </>
        )}
      </Card.Content>
    </Card>
  );
}

function Spark({ series, icon, label, testID }: { series: { date: string; value: number }[]; icon: string; label: (n: string) => string; testID: string }) {
  const { t: tt, n } = usePrefs();
  const theme = useTheme();
  const c = weekChange(series);
  const week = series.slice(-7);
  const max = Math.max(0, ...week.map((d) => d.value));
  const tone = semantic(theme);
  const up = c.pct !== null && c.pct >= 0;
  return (
    <View style={styles.spark} testID={testID} accessible accessibilityLabel={label(n(Math.round(c.now * 10) / 10))}>
      <View style={styles.sparkText}>
        <View style={styles.line}>
          <Icon source={icon} size={18} color={theme.colors.primary} />
          <Text variant="titleSmall" numberOfLines={1}>
            {label(n(Math.round(c.now * 10) / 10))}
          </Text>
        </View>
        {c.pct !== null && (
          <View style={[styles.delta, { backgroundColor: up ? tone.goodBg : theme.colors.errorContainer }]}>
            <Icon source={up ? "trending-up" : "trending-down"} size={14} color={up ? tone.good : theme.colors.onErrorContainer} />
            <Text variant="labelMedium" style={{ color: up ? tone.good : theme.colors.onErrorContainer }}>
              {tt("home.vsLast", { pct: `${up ? "+" : ""}${n(c.pct)}` })}
            </Text>
          </View>
        )}
      </View>
      <View style={styles.bars}>
        {week.map((d, i) => (
          <View key={d.date} style={styles.slot}>
            <View
              style={{
                height: max > 0 ? `${Math.max(d.value > 0 ? 8 : 4, (d.value / max) * 100)}%` : "4%",
                borderRadius: 4,
                backgroundColor: d.value > 0 ? (i === week.length - 1 ? theme.colors.primary : theme.colors.inversePrimary) : theme.colors.surfaceVariant,
              }}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.lg },
  body: { gap: 16 },
  spark: { flexDirection: "row", alignItems: "center", gap: 12 },
  sparkText: { flex: 1, gap: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  delta: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 8, height: 24, borderRadius: 12 },
  bars: { width: 112, height: 48, flexDirection: "row", alignItems: "flex-end", gap: 4 },
  slot: { flex: 1, height: "100%", justifyContent: "flex-end" },
});
