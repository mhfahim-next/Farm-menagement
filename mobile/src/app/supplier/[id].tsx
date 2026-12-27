import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, List, Text, useTheme } from "react-native-paper";
import { OfflineNote } from "@/components/offline-note";
import { usePull } from "@/components/pull";
import { RecordMenu } from "@/components/record-menu";
import { useCached } from "@/lib/cache";
import { isManager, isStaff, useStock } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { useRemove } from "@/lib/outbox";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { fetchSupplier, openReceipt, useSuppliers } from "@/lib/suppliers";
import { useToast } from "@/lib/toast";
import { unpaidPurchases } from "@/lib/trade";

/** One supplier: what is owed, and the purchases, returns and payments, newest first. */
export default function SupplierPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, n, money, date } = usePrefs();
  const theme = useTheme();
  const toast = useToast();
  const { current } = useSession();
  const farm = current?.farm;
  const currency = farm?.currency ?? "BDT";
  const suppliers = useSuppliers(farm?.id);
  const history = useCached(farm && id ? `supplier.${id}` : null, () => fetchSupplier(farm!.id, id));
  const { data: stock } = useStock(farm?.id);
  const { reload: reloadSuppliers } = suppliers;
  const { reload: reloadHistory } = history;
  const reload = useCallback(() => Promise.all([reloadSuppliers(), reloadHistory()]), [reloadSuppliers, reloadHistory]);
  const pull = usePull(reload);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  const remove = useRemove();
  const staff = isStaff(current?.role);
  const manager = isManager(current?.role);
  const s = (suppliers.data ?? []).find((x) => x.id === id);
  const due = Number(s?.due ?? 0);
  const moves = history.data?.moves ?? [];
  const unpaid = new Set(unpaidPurchases(due, moves.filter((m) => m.move_type === "purchase")).map((u) => u.move.id));
  const today = farmToday();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/stock"));
  const del = async (table: "inventory_moves" | "supplier_payments", rowId: string) => {
    const r = await remove(table, rowId, `${t("rec.delete")} · ${s?.name ?? ""}`);
    toast(r.error ? `${t("common.error")} ${r.error}` : r.queued ? t("entry.queued") : t("rec.deleted"));
    void reload();
  };

  const lines = [
    ...moves.map((m) => {
      const item = (stock ?? []).find((i) => i.id === m.item_id);
      const back = m.move_type === "return";
      const total = Number(m.total_cost ?? 0);
      const paid = m.paid_amount == null ? total : Number(m.paid_amount);
      const late = m.due_date !== null && m.due_date !== undefined && unpaid.has(m.id);
      return {
        key: `m${m.id}`,
        date: m.move_date,
        title: `${back ? `${t("stock.move.return")} · ` : ""}${item?.name ?? ""} · ${n(Number(m.quantity), 2)} ${item ? t(`unit.${item.unit}` as "unit.kg") : ""}`,
        note: [
          paid > 0 ? t(back ? "sup.refundedThen" : "sup.paidThen", { amount: money(paid, currency) }) : "",
          late ? t("sup.payBy", { date: date(m.due_date) }) : "",
        ],
        late: late && m.due_date! < today,
        amount: m.total_cost === null ? "—" : `${back ? "−" : ""}${money(total, currency)}`,
        icon: back ? "keyboard-return" : "cart-outline",
        good: back,
        menu: (
          <RecordMenu
            extras={m.photo_path ? [{ icon: "image", title: t("stock.photo"), onPress: () => void openReceipt(m.photo_path!).catch(() => toast(t("common.error"))) }] : undefined}
            onEdit={staff ? () => router.push({ pathname: back ? "/record/stock-move" : "/record/purchase", params: { id: m.id, item: m.item_id, type: m.move_type } }) : undefined}
            onDelete={manager ? () => del("inventory_moves", m.id) : undefined}
            testID={`line-menu-m${m.id}`}
          />
        ),
      };
    }),
    ...(history.data?.payments ?? []).map((p) => ({
      key: `p${p.id}`,
      date: p.pay_date,
      title: `${t("sup.paymentWord")} · ${t(`pay.${p.method}`)}`,
      note: [p.notes ?? ""],
      late: false,
      amount: `−${money(Number(p.amount), currency)}`,
      icon: "cash-check",
      good: true,
      menu: <RecordMenu onDelete={manager ? () => del("supplier_payments", p.id) : undefined} testID={`line-menu-p${p.id}`} />,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="supplier-page">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={s?.name ?? ""} />
        <Appbar.Action icon="file-document-outline" onPress={() => router.push({ pathname: "/supplier-account/[id]", params: { id } })} accessibilityLabel={t("sup.account")} testID="supplier-account" />
        {s?.phone ? <Appbar.Action icon="phone" onPress={() => Linking.openURL(`tel:${s.phone}`)} accessibilityLabel={t("sale.call")} /> : null}
        {s && staff ? <Appbar.Action icon="pencil-outline" onPress={() => router.push({ pathname: "/record/supplier", params: { id } })} accessibilityLabel={t("rec.edit")} testID="supplier-edit" /> : null}
      </Appbar.Header>
      <ScrollView refreshControl={pull} contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {(suppliers.offline || history.offline) && <OfflineNote />}
          {s && (
            <Card mode="contained" style={[styles.card, { backgroundColor: due > 0 ? theme.colors.errorContainer : theme.colors.primaryContainer }]}>
              <Card.Content>
                <Text variant="labelLarge">{due < 0 ? t("sup.advanceGiven", { amount: "" }).replace(/[:\s]+$/, "") : t("sup.owedTotal")}</Text>
                <Text variant="headlineMedium" testID="supplier-due">
                  {money(Math.abs(due), currency)}
                </Text>
              </Card.Content>
            </Card>
          )}
          {staff && s && (
            <View style={styles.actions}>
              <Button mode="contained" icon="cash-check" onPress={() => router.push({ pathname: "/record/supplier-pay", params: { supplier: id } })} testID="supplier-pay">
                {t("sup.payShort")}
              </Button>
              <Button mode="contained-tonal" icon="cart-plus" onPress={() => router.push({ pathname: "/record/purchase", params: { supplier: id } })} testID="supplier-buy">
                {t("stock.buy")}
              </Button>
              <Button mode="outlined" icon="keyboard-return" onPress={() => router.push({ pathname: "/record/stock-move", params: { type: "return", supplier: id } })} testID="supplier-return">
                {t("stock.move.return")}
              </Button>
            </View>
          )}
          <Text variant="titleMedium" style={{ marginTop: 8 }}>
            {t("sup.statement")}
          </Text>
          {history.data && lines.length === 0 && <Text style={{ color: theme.colors.onSurfaceVariant }}>{t("sup.noEntries")}</Text>}
          {lines.map((l) => (
            <List.Item
              key={l.key}
              title={l.title}
              titleNumberOfLines={2}
              descriptionNumberOfLines={3}
              description={[date(l.date), ...l.note].filter(Boolean).join(" · ")}
              descriptionStyle={l.late ? { color: theme.colors.error } : undefined}
              left={(p) => <List.Icon {...p} icon={l.icon} color={l.good ? theme.colors.primary : p.color} />}
              right={() => (
                <View style={styles.right}>
                  <Text variant="titleSmall" style={{ color: l.good ? theme.colors.primary : theme.colors.onSurface }}>
                    {l.amount}
                  </Text>
                  {l.menu}
                </View>
              )}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 10 },
  card: { borderRadius: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  right: { flexDirection: "row", alignItems: "center" },
});
