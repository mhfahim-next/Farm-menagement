import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Avatar, Button, Card, Icon, IconButton, List, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EmptyState } from "@/components/empty-state";
import { Skeleton, SkeletonList } from "@/components/motion";
import { OfflineNote } from "@/components/offline-note";
import { SyncBar } from "@/components/sync-bar";
import { useCached } from "@/lib/cache";
import { fetchLedger, fetchSales, useBuyers } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { monthRange, profitBy } from "@/lib/records";
import { RADIUS, semantic } from "@/lib/theme";
import { pctChange, sameDaysLastMonth } from "@/lib/trend";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";

/** Who owes what, the latest sales, and buttons to record a sale or a payment. */
export default function Sales() {
  const { t, n, money, date } = usePrefs();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const farm = useSession().current?.farm;
  const currency = farm?.currency ?? "BDT";
  const buyers = useBuyers(farm?.id);
  const sales = useCached(farm ? `sales.${farm.id}` : null, () => fetchSales(farm!.id));
  // This month's money in and out (the same numbers as the Profit page).
  const range = monthRange(farmToday(), "this");
  const ledger = useCached(farm ? `ledger.${farm.id}.${range.from}` : null, () => fetchLedger(farm!.id, range.from, range.to));
  const month = ledger.data ? profitBy(ledger.data).total : null;
  // The same days last month, to say whether money in is up or down.
  const before = sameDaysLastMonth(farmToday());
  const prev = useCached(farm ? `ledger.${farm.id}.${before.from}.${before.to}` : null, () => fetchLedger(farm!.id, before.from, before.to));
  const change = month && prev.data ? pctChange(month.income, profitBy(prev.data).total.income) : null;
  const tone = semantic(theme);
  const [refreshing, setRefreshing] = useState(false);
  const { reload: reloadBuyers } = buyers;
  const { reload: reloadSales } = sales;
  const { reload: reloadLedger } = ledger;

  // Fresh numbers each time the tab is opened (after a sale or payment).
  useFocusEffect(
    useCallback(() => {
      reloadBuyers();
      reloadSales();
      reloadLedger();
    }, [reloadBuyers, reloadSales, reloadLedger]),
  );

  const list = [...(buyers.data ?? [])].sort((a, b) => Number(b.due) - Number(a.due) || a.name.localeCompare(b.name));
  const totalDue = list.reduce((s, b) => s + Math.max(0, Number(b.due)), 0);
  const names = new Map(list.map((b) => [b.id, b.name]));

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([reloadBuyers(), reloadSales(), reloadLedger()]);
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[theme.colors.primary]} />}
      testID="sales"
    >
      <View style={styles.inner}>
        <Text variant="headlineSmall" accessibilityRole="header">
          {t("sale.tabTitle")}
        </Text>
        <SyncBar />
        {(buyers.offline || sales.offline) && <OfflineNote />}
        <Pressable
          onPress={() => router.push("/profit")}
          accessibilityRole="button"
          accessibilityLabel={t("profit.short")}
          style={({ pressed }) => [styles.month, { backgroundColor: theme.colors.elevation.level2, opacity: pressed ? 0.85 : 1 }]}
          testID="open-profit"
        >
          <View style={styles.monthHead}>
            <Text variant="titleSmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {t("sale.month")}
            </Text>
            <Icon source="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />
          </View>
          <View style={styles.monthRow}>
            {(
              [
                ["in", t("sale.monthIn"), month?.income, theme.colors.onSurface],
                ["out", t("sale.monthOut"), month?.cost, theme.colors.onSurface],
                ["profit", t("sale.monthProfit"), month?.profit, (month?.profit ?? 0) >= 0 ? theme.colors.primary : theme.colors.error],
              ] as const
            ).map(([k, label, value, color]) => (
              <View key={k} style={styles.flex} testID={`month-${k}`}>
                {value === undefined ? (
                  <Skeleton width="80%" height={24} />
                ) : (
                  <Text variant="titleLarge" style={[styles.num, { color }]} numberOfLines={1} adjustsFontSizeToFit>
                    {money(Math.round(value), currency)}
                  </Text>
                )}
                <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
          {change !== null && (
            <View style={[styles.delta, { backgroundColor: change >= 0 ? tone.goodBg : theme.colors.errorContainer }]} testID="month-change">
              <Icon source={change >= 0 ? "trending-up" : "trending-down"} size={16} color={change >= 0 ? tone.good : theme.colors.onErrorContainer} />
              <Text variant="labelMedium" style={{ color: change >= 0 ? tone.good : theme.colors.onErrorContainer }}>
                {t("sale.vsLastMonth", { pct: `${change >= 0 ? "+" : ""}${n(change)}` })}
              </Text>
            </View>
          )}
        </Pressable>

        <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.primaryContainer }]}>
          <Card.Content style={styles.dueBox}>
            <Text variant="labelLarge" style={{ color: theme.colors.onPrimaryContainer }}>
              {t("sale.totalDue")}
            </Text>
            <Text variant="headlineMedium" style={[styles.num, { color: theme.colors.onPrimaryContainer }]} testID="total-due">
              {money(totalDue, currency)}
            </Text>
          </Card.Content>
        </Card>

        <Button mode="contained" icon="cart-plus" onPress={() => router.push("/record/sale")} contentStyle={styles.btn} testID="new-sale">
          {t("sale.newSale")}
        </Button>
        <View style={styles.actions}>
          <Button mode="contained-tonal" icon="account-plus-outline" onPress={() => router.push("/record/buyer")} style={styles.flex} contentStyle={styles.btn} testID="new-buyer">
            {t("sale.newBuyer")}
          </Button>
          <Button mode="outlined" icon="cash-minus" onPress={() => router.push("/record/expense")} style={styles.flex} contentStyle={styles.btn} testID="new-expense">
            {t("txn.short")}
          </Button>
        </View>

        <Text variant="titleMedium" style={styles.section}>
          {t("sale.buyers")}
        </Text>
        {!buyers.data && buyers.loading ? (
          <SkeletonList rows={3} />
        ) : list.length === 0 ? (
          <EmptyState icon="account-group-outline" title={t("sale.noBuyers")} testID="buyers-empty" />
        ) : (
          list.map((b) => {
            const due = Number(b.due) > 0;
            return (
              <View key={b.id} style={[styles.item, { backgroundColor: theme.colors.elevation.level1 }]}>
                <List.Item
                  title={b.name}
                  description={b.last_sale ? t("sale.lastSale", { date: date(b.last_sale) }) : (b.phone ?? "")}
                  onPress={() => router.push({ pathname: "/buyer/[id]", params: { id: b.id } })}
                  left={() => (
                    <Avatar.Text
                      size={40}
                      label={b.name.trim().charAt(0).toUpperCase() || "?"}
                      style={[styles.center, { backgroundColor: due ? theme.colors.errorContainer : theme.colors.secondaryContainer }]}
                      color={due ? theme.colors.onErrorContainer : theme.colors.onSecondaryContainer}
                    />
                  )}
                  right={() => (
                    <Text variant="titleSmall" style={[styles.center, styles.num, { color: due ? theme.colors.error : theme.colors.onSurfaceVariant }]}>
                      {due ? money(Number(b.due), currency) : t("sale.noDue")}
                    </Text>
                  )}
                  testID={`buyer-${b.name}`}
                />
                {due && (
                  <View style={styles.buyerActions}>
                    {b.phone ? (
                      <IconButton
                        icon="phone-outline"
                        mode="outlined"
                        size={20}
                        onPress={() => Linking.openURL(`tel:${b.phone}`)}
                        accessibilityLabel={t("sale.call")}
                        testID={`call-${b.name}`}
                      />
                    ) : null}
                    <Button
                      mode="contained-tonal"
                      icon="cash-plus"
                      onPress={() => router.push({ pathname: "/record/payment", params: { buyer: b.id } })}
                      testID={`pay-${b.name}`}
                    >
                      {t("sale.takePay")}
                    </Button>
                  </View>
                )}
              </View>
            );
          })
        )}

        <Text variant="titleMedium" style={styles.section}>
          {t("sale.recent")}
        </Text>
        {!sales.data && sales.loading ? (
          <SkeletonList rows={3} />
        ) : (sales.data?.sales ?? []).length === 0 ? (
          <EmptyState icon="receipt-text-outline" title={t("sale.noSales")} testID="sales-empty" />
        ) : (
          (sales.data?.sales ?? []).slice(0, 15).map((s) => (
            <List.Item
              key={s.id}
              title={`${t(`product.${s.product}` as "product.milk")} · ${n(Number(s.quantity), 2)} ${t(`unit.${s.unit}` as "unit.kg")}`}
              description={`${date(s.sale_date)} · ${s.buyer_id ? (names.get(s.buyer_id) ?? "") : t("sale.cash")}`}
              left={(p) => <List.Icon {...p} icon="receipt-text-outline" />}
              right={() => (
                <View style={styles.center}>
                  <Text variant="titleSmall">{money(Number(s.amount), currency)}</Text>
                  {Number(s.amount) > Number(s.paid_amount) && (
                    <Text variant="labelSmall" style={{ color: theme.colors.error }}>
                      {t("sale.dueN", { amount: money(Number(s.amount) - Number(s.paid_amount), currency) })}
                    </Text>
                  )}
                </View>
              )}
            />
          ))
        )}
        {list.length === 0 && (sales.data?.sales ?? []).length === 0 && (
          <View style={styles.hint}>
            <Icon source="information-outline" size={18} color={theme.colors.onSurfaceVariant} />
            <Text variant="bodySmall" style={[styles.flex, { color: theme.colors.onSurfaceVariant }]}>
              {t("sale.hint")}
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 12 },
  card: { borderRadius: RADIUS.lg },
  month: { borderRadius: RADIUS.lg, padding: 16, gap: 8 },
  monthHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthRow: { flexDirection: "row", gap: 12 },
  num: { fontVariant: ["tabular-nums"] },
  dueBox: { gap: 4 },
  actions: { flexDirection: "row", gap: 12 },
  flex: { flex: 1 },
  btn: { height: 48 },
  section: { marginTop: 12 },
  item: { borderRadius: RADIUS.md, overflow: "hidden" },
  buyerActions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
  center: { alignSelf: "center", alignItems: "flex-end" },
  hint: { flexDirection: "row", gap: 8, marginTop: 8 },
  delta: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, height: 28, borderRadius: 14 },
});
