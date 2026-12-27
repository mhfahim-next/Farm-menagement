import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, List, Text, useTheme } from "react-native-paper";
import { OfflineNote } from "@/components/offline-note";
import { addMonths, monthBounds } from "@/lib/bill";
import { whatsappLink } from "@/lib/bill-doc";
import { useCached } from "@/lib/cache";
import { useStock } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { sharePdf } from "@/lib/share";
import { accountHtml, accountText, dueText, lineAmount, lineTitle, supplierAccount } from "@/lib/supplier-doc";
import { fetchSupplier, useSuppliers } from "@/lib/suppliers";
import { useToast } from "@/lib/toast";

/** A supplier's account for one month, to share as a PDF or on WhatsApp. */
export default function SupplierAccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, n, money, date, month: monthName } = usePrefs();
  const fmt = { t, n, money, date: (d: string | null | undefined) => date(d) };
  const theme = useTheme();
  const toast = useToast();
  const farm = useSession().current?.farm;
  const currency = farm?.currency ?? "BDT";
  const [month, setMonth] = useState(farmToday().slice(0, 7));
  const { from, to } = monthBounds(month)!;
  const suppliers = useSuppliers(farm?.id);
  const { data: stock } = useStock(farm?.id);
  const history = useCached(farm && id ? `supplierAccount.${id}.${month}` : null, () => fetchSupplier(farm!.id, id, to));
  const s = (suppliers.data ?? []).find((x) => x.id === id);
  const a = s && history.data ? supplierAccount(Number(s.opening_due), history.data.moves, history.data.payments, from, to) : null;
  const label = monthName(`${month}-01`);
  const doc = farm ? { name: farm.name, location: farm.location, currency } : null;
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/supplier/${id}`));
  const pdf = async () => {
    if (!a || !s || !doc) return;
    try {
      await sharePdf(`account-${s.name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${month}.pdf`, accountHtml(a, label, doc, s, stock ?? [], fmt));
    } catch (e) {
      toast(`${t("common.error")} ${e instanceof Error ? e.message : ""}`);
    }
  };

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="supplier-account-screen">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={`${t("sup.account")} · ${s?.name ?? ""}`} />
      </Appbar.Header>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {history.offline && <OfflineNote />}
          <View style={styles.row}>
            <Button icon="chevron-left" onPress={() => setMonth(addMonths(month, -1))} testID="account-prev">
              {t("bill.prev")}
            </Button>
            <Text variant="titleMedium" style={styles.month}>
              {label}
            </Text>
            <Button icon="chevron-right" contentStyle={{ flexDirection: "row-reverse" }} onPress={() => setMonth(addMonths(month, 1))} testID="account-next">
              {t("bill.next")}
            </Button>
          </View>
          {a && s && doc && (
            <>
              <Card mode="contained" style={[styles.card, { backgroundColor: a.closing > 0 ? theme.colors.errorContainer : theme.colors.primaryContainer }]}>
                <Card.Content style={{ gap: 4 }}>
                  {(
                    [
                      [t("sup.startDue"), dueText(a.opening, fmt, currency)],
                      [t("sup.monthBought"), money(a.bought, currency)],
                      [t("sup.monthPaid"), money(a.paid, currency)],
                      [t("sup.endDue"), dueText(a.closing, fmt, currency)],
                    ] as const
                  ).map(([k, v], i) => (
                    <View key={k} style={styles.row}>
                      <Text variant={i === 3 ? "titleMedium" : "bodyMedium"} style={styles.flex}>
                        {k}
                      </Text>
                      <Text variant={i === 3 ? "titleMedium" : "titleSmall"}>{v}</Text>
                    </View>
                  ))}
                </Card.Content>
              </Card>
              <View style={styles.row}>
                <Button mode="contained" icon="file-pdf-box" style={styles.flex} onPress={pdf} testID="account-pdf">
                  {t("bill.sharePdf")}
                </Button>
                <Button mode="contained-tonal" icon="whatsapp" style={styles.flex} onPress={() => Linking.openURL(whatsappLink(s.phone, accountText(a, label, doc, s, fmt)))} testID="account-whatsapp">
                  {t("bill.whatsapp")}
                </Button>
              </View>
              {a.lines.length === 0 && <Text style={{ color: theme.colors.onSurfaceVariant }}>{t("sup.nothing")}</Text>}
              {a.lines.map((l) => (
                <List.Item
                  key={`${l.kind}${l.id}`}
                  title={lineTitle(l, stock ?? [], fmt)}
                  description={`${date(l.date)} · ${t("bill.balance")} ${dueText(l.balance, fmt, currency)}`}
                  right={() => (
                    <Text variant="titleSmall" style={{ alignSelf: "center", color: l.kind === "payment" ? theme.colors.primary : theme.colors.onSurface }}>
                      {lineAmount(l, fmt, currency)}
                    </Text>
                  )}
                />
              ))}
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
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 10 },
  card: { borderRadius: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  month: { flex: 1, textAlign: "center" },
});
