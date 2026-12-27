import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, Chip, FAB, List, SegmentedButtons, Text, useTheme } from "react-native-paper";
import { OfflineNote } from "@/components/offline-note";
import { isStaff, useStock } from "@/lib/data";
import { usePrefs } from "@/lib/prefs";
import { daysLeft } from "@/lib/records";
import { useSession } from "@/lib/session";
import { useSuppliers } from "@/lib/suppliers";
import { usePull } from "@/components/pull";

/** Feed, medicine and other stock: what is left, how long it lasts, what is running low. */
export default function Stock() {
  const { t, n, money, date } = usePrefs();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState(params.tab === "suppliers" ? "suppliers" : "items");
  const theme = useTheme();
  const { current } = useSession();
  const { data, offline, reload } = useStock(current?.farm.id);
  const suppliers = useSuppliers(current?.farm.id);
  const { reload: reloadSuppliers } = suppliers;
  const currency = current?.farm.currency ?? "BDT";
  const staff = isStaff(current?.role);
  const pull = usePull(() => Promise.all([reload(), reloadSuppliers()]));
  const [showArchived, setShowArchived] = useState(false);
  useFocusEffect(
    useCallback(() => {
      reload();
      reloadSuppliers();
    }, [reload, reloadSuppliers]),
  );
  const items = (data ?? []).filter((i) => showArchived || !i.archived);
  const sellers = (suppliers.data ?? []).filter((s) => showArchived || !s.archived);
  const owed = sellers.reduce((x, s) => x + Math.max(0, Number(s.due)), 0);
  const low = items.filter((i) => i.low_stock !== null && Number(i.on_hand) <= Number(i.low_stock));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="stock">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={t("stock.title")} />
      </Appbar.Header>
      <ScrollView refreshControl={pull} contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {offline && <OfflineNote />}
          <SegmentedButtons
            value={tab}
            onValueChange={setTab}
            buttons={[
              { value: "items", label: t("stock.tabItems"), icon: "warehouse", testID: "tab-items" },
              { value: "suppliers", label: t("sup.supplier"), icon: "store-outline", testID: "tab-suppliers" },
            ]}
          />
          {tab === "suppliers" && owed > 0 && (
            <Card mode="contained" style={[styles.item, { backgroundColor: theme.colors.errorContainer }]}>
              <Card.Content>
                <Text variant="labelLarge">{t("sup.owedTotal")}</Text>
                <Text variant="headlineSmall" testID="suppliers-owed">
                  {money(owed, currency)}
                </Text>
              </Card.Content>
            </Card>
          )}
          {staff && (
            <Button mode="contained-tonal" icon="cart-plus" onPress={() => router.push("/record/purchase")} testID="stock-purchase">
              {t("sup.buyMore")}
            </Button>
          )}
          {tab === "items" && low.length > 0 && (
            <Text variant="titleSmall" style={{ color: theme.colors.error }} testID="stock-low">
              {t("stock.lowN", { n: low.length })}
            </Text>
          )}
          <View style={styles.row}>
            <Chip selected={!showArchived} showSelectedCheck compact onPress={() => setShowArchived(false)}>
              {t("animals.active")}
            </Chip>
            <Chip selected={showArchived} showSelectedCheck compact onPress={() => setShowArchived(true)}>
              {t("animals.all")}
            </Chip>
          </View>
          {tab === "suppliers" && suppliers.data && sellers.length === 0 && <Text style={{ textAlign: "center", marginTop: 24, color: theme.colors.onSurfaceVariant }}>{`${t("sup.empty")} ${t("sup.emptyBody")}`}</Text>}
          {tab === "suppliers" &&
            sellers.map((s) => {
              const due = Number(s.due);
              return (
                <List.Item
                  key={s.id}
                  title={s.name}
                  description={[s.last_purchase ? `${t("sup.lastPurchase")}: ${date(s.last_purchase)}` : "", s.archived ? t("stock.archived") : ""].filter(Boolean).join(" · ") || undefined}
                  onPress={() => router.push({ pathname: "/supplier/[id]", params: { id: s.id } })}
                  left={(p) => <List.Icon {...p} icon="store-outline" />}
                  right={() => (
                    <Text variant="titleSmall" style={[styles.center, { color: due > 0 ? theme.colors.error : theme.colors.primary }]}>
                      {due > 0 ? t("sup.owes", { amount: money(due, currency) }) : due < 0 ? t("sup.advanceGiven", { amount: money(-due, currency) }) : t("sup.clear")}
                    </Text>
                  )}
                  style={[styles.item, { backgroundColor: theme.colors.elevation.level1 }]}
                  testID={`supplier-${s.name}`}
                />
              );
            })}
          {tab === "items" && data && items.length === 0 && <Text style={{ textAlign: "center", marginTop: 24, color: theme.colors.onSurfaceVariant }}>{t("stock.empty")}</Text>}
          {tab === "items" && items.map((i) => {
            const isLow = i.low_stock !== null && Number(i.on_hand) <= Number(i.low_stock);
            const left = daysLeft(Number(i.on_hand), Number(i.used_30d));
            return (
              <List.Item
                key={i.id}
                title={i.name}
                description={[t(`stock.kind.${i.kind}` as "stock.kind.feed"), left !== null ? t("stock.daysLeft", { n: left }) : "", i.archived ? t("stock.archived") : ""].filter(Boolean).join(" · ")}
                onPress={() => router.push({ pathname: "/stock/[id]", params: { id: i.id } })}
                left={(p) => <List.Icon {...p} icon={i.kind === "feed" ? "sack" : i.kind === "vaccine" ? "needle" : "pill"} color={isLow ? theme.colors.error : p.color} />}
                right={() => (
                  <Text variant="titleSmall" style={[styles.center, { color: isLow ? theme.colors.error : theme.colors.onSurface }]}>
                    {`${n(Number(i.on_hand), 2)} ${t(`unit.${i.unit}` as "unit.kg")}`}
                  </Text>
                )}
                style={[styles.item, { backgroundColor: theme.colors.elevation.level1 }]}
                testID={`stock-item-${i.name}`}
              />
            );
          })}
        </View>
      </ScrollView>
      {staff && (tab === "items" ? <FAB icon="plus" label={t("stock.newItem")} style={styles.fab} onPress={() => router.push("/record/stock-item")} testID="add-stock-item" /> : <FAB icon="plus" label={t("sup.new")} style={styles.fab} onPress={() => router.push("/record/supplier")} testID="add-supplier" />)}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 96 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 8 },
  row: { flexDirection: "row", gap: 8 },
  item: { borderRadius: 16 },
  center: { alignSelf: "center" },
  fab: { position: "absolute", right: 16, bottom: 16 },
});
