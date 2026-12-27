import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, List, Text, useTheme } from "react-native-paper";
import { RecordMenu } from "@/components/record-menu";
import { useCached } from "@/lib/cache";
import { fetchMoves, isManager, isStaff, useStock } from "@/lib/data";
import { usePrefs } from "@/lib/prefs";
import { daysLeft } from "@/lib/records";
import { useSession } from "@/lib/session";
import { useRemove } from "@/lib/outbox";
import { fetchPurchases, openReceipt } from "@/lib/suppliers";
import { lotsLeft, priceBySupplier } from "@/lib/trade";
import { farmToday } from "@/lib/dates";
import { useToast } from "@/lib/toast";
import { usePull } from "@/components/pull";

/** One stock item: on hand, average cost, days left, and its purchases, uses and counts. */
export default function StockItemPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, n, money, date } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const currency = current?.farm.currency ?? "BDT";
  const stock = useStock(current?.farm.id);
  const moves = useCached(id ? `moves.${id}` : null, () => fetchMoves(id));
  const purchases = useCached(id ? `purchases.${id}` : null, () => fetchPurchases(id));
  const { reload: reloadPurchases } = purchases;
  const toast = useToast();
  const remove = useRemove();
  const { reload: reloadStock } = stock;
  const { reload: reloadMoves } = moves;
  const pull = usePull(() => Promise.all([reloadStock(), reloadMoves(), reloadPurchases()]));
  const reload = useCallback(() => {
    reloadStock();
    reloadMoves();
    reloadPurchases();
  }, [reloadStock, reloadMoves, reloadPurchases]);
  useFocusEffect(reload);
  const item = (stock.data ?? []).find((i) => i.id === id);
  const unit = item ? t(`unit.${item.unit}` as "unit.kg") : "";
  const prices = priceBySupplier(purchases.data ?? []);
  // What is left of each lot with an expiry date (optional on a purchase).
  const lots = item ? lotsLeft(Number(item.on_hand), (purchases.data ?? []).flatMap((m) => (m.expiry_date ? [{ id: m.id, expiry_date: m.expiry_date, quantity: Number(m.quantity) }] : []))) : [];
  const today = farmToday();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/stock"));
  const staff = isStaff(current?.role);
  const move = (type: string) => router.push({ pathname: "/record/stock-move", params: { item: id, type } });

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="stock-item">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={item?.name ?? ""} />
        {item && staff ? <Appbar.Action icon="pencil-outline" onPress={() => router.push({ pathname: "/record/stock-item", params: { id } })} accessibilityLabel={t("rec.edit")} testID="stock-edit" /> : null}
      </Appbar.Header>
      <ScrollView refreshControl={pull} contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {item && (
            <>
              <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.primaryContainer }]}>
                <Card.Content style={{ gap: 4 }}>
                  <Text variant="labelLarge">{t("stock.onHand")}</Text>
                  <Text variant="headlineMedium" testID="stock-on-hand">{`${n(Number(item.on_hand), 2)} ${unit}`}</Text>
                  {item.avg_cost !== null && <Text variant="bodyMedium">{t("stock.avgCost", { amount: money(Math.round(Number(item.avg_cost) * 100) / 100, currency), unit })}</Text>}
                  {daysLeft(Number(item.on_hand), Number(item.used_30d)) !== null && (
                    <Text variant="bodyMedium">{t("stock.daysLeft", { n: daysLeft(Number(item.on_hand), Number(item.used_30d))! })}</Text>
                  )}
                  {item.low_stock !== null && <Text variant="bodySmall">{t("stock.lowAt", { n: n(Number(item.low_stock), 2), unit })}</Text>}
                </Card.Content>
              </Card>
              {staff && (
                <View style={styles.actions}>
                  <Button mode="contained" icon="cart-plus" compact onPress={() => router.push({ pathname: "/record/purchase", params: { item: id } })} testID="stock-buy">
                    {t("stock.buy")}
                  </Button>
                  <Button mode="contained-tonal" icon="minus-circle-outline" compact onPress={() => move("use")} testID="stock-use">
                    {t("stock.use")}
                  </Button>
                  <Button mode="outlined" icon="counter" compact onPress={() => move("adjust")} testID="stock-count">
                    {t("stock.count")}
                  </Button>
                  <Button mode="outlined" icon="keyboard-return" compact onPress={() => move("return")} testID="stock-return">
                    {t("stock.move.return")}
                  </Button>
                </View>
              )}
              {lots.length > 0 && (
                <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]} testID="stock-lots">
                  <Card.Title title={t("stock.lots")} subtitle={t("stock.lotsDesc")} subtitleNumberOfLines={3} titleVariant="titleMedium" />
                  <Card.Content style={{ gap: 6 }}>
                    {lots.map(({ lot, left }) => (
                      <View key={lot.id} style={styles.line}>
                        <Text style={lot.expiry_date < today ? { color: theme.colors.error } : undefined}>{`${date(lot.expiry_date)}${lot.expiry_date < today ? ` · ${t("stock.expired")}` : ""}`}</Text>
                        <Text variant="titleSmall">{`${n(left, 2)} ${unit}`}</Text>
                      </View>
                    ))}
                  </Card.Content>
                </Card>
              )}
              {prices.length > 0 && (
                <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]} testID="stock-prices">
                  <Card.Title title={t("stock.prices")} subtitle={t("stock.pricesDesc", { unit })} subtitleNumberOfLines={2} titleVariant="titleMedium" />
                  <Card.Content style={{ gap: 8 }}>
                    {prices.map((p, i) => (
                      <View key={p.key} style={styles.line}>
                        <View style={styles.flex}>
                          <Text style={i === 0 && prices.length > 1 && prices[1].last > p.last ? { color: theme.colors.primary, fontWeight: "700" } : undefined}>{`${p.supplier ?? t("sup.none")}${i === 0 && prices.length > 1 && prices[1].last > p.last ? ` · ${t("stock.priceBest")}` : ""}`}</Text>
                          <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{`${date(p.lastDate)} · ${t("stock.priceAverage")} ${money(p.average, currency)}`}</Text>
                        </View>
                        <Text variant="titleSmall">{money(p.last, currency)}</Text>
                      </View>
                    ))}
                  </Card.Content>
                </Card>
              )}
              <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
                <Card.Title title={t("stock.history")} titleVariant="titleMedium" />
                {(moves.data ?? []).length === 0 ? (
                  <Card.Content>
                    <Text style={{ color: theme.colors.onSurfaceVariant }}>{t("stock.noMoves")}</Text>
                  </Card.Content>
                ) : (
                  (moves.data ?? []).map((m) => (
                    <List.Item
                      key={m.id}
                      title={`${t(`stock.move.${m.move_type}` as "stock.move.use")} · ${Number(m.quantity) > 0 && m.move_type === "adjust" ? "+" : ""}${n(Number(m.quantity), 2)} ${unit}`}
                      description={[date(m.move_date), m.total_cost !== null ? money(Number(m.total_cost), currency) : "", m.supplier ?? "", m.log_id ? t("stock.fromLog") : "", m.health_id ? t("stock.fromHealth") : "", m.source ? t(m.source === "cattle_feed_auto" ? "stock.fromFeedAuto" : "stock.fromFeed") : "", m.expiry_date ? t("stock.expiresOn", { date: date(m.expiry_date) }) : ""].filter(Boolean).join(" · ")}
                      descriptionNumberOfLines={3}
                      left={(p) => <List.Icon {...p} icon={m.move_type === "purchase" ? "cart-plus" : m.move_type === "return" ? "keyboard-return" : m.move_type === "use" ? "minus-circle-outline" : "counter"} />}
                      right={() =>
                        !m.log_id && !m.health_id ? (
                          <RecordMenu
                            extras={m.photo_path ? [{ icon: "image", title: t("stock.photo"), onPress: () => void openReceipt(m.photo_path!).catch(() => toast(t("common.error"))) }] : undefined}
                            onEdit={staff && m.move_type !== "adjust" ? () => router.push({ pathname: m.move_type === "purchase" ? "/record/purchase" : "/record/stock-move", params: { id: m.id, item: id, type: m.move_type } }) : undefined}
                            onDelete={!isManager(current?.role) ? undefined : async () => {
                              const r = await remove("inventory_moves", m.id, `${t("rec.delete")} · ${item?.name ?? ""}`);
                              toast(r.error ? `${t("common.error")} ${r.error}` : r.queued ? t("entry.queued") : t("rec.deleted"));
                              reload();
                            }}
                          />
                        ) : null
                      }
                    />
                  ))
                )}
              </Card>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 12 },
  card: { borderRadius: 20 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
