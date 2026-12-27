import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, FAB, List, Text, useTheme } from "react-native-paper";
import { OfflineNote } from "@/components/offline-note";
import { StaffBalance } from "@/components/staff-balance";
import { useOptions, useStaffLedgers, useStaffMonth } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { optionLabel } from "@/lib/options";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { usePull } from "@/components/pull";

/** Farm workers: today's attendance, and each one's running account (still due, or taken in advance). */
export default function Staff() {
  const { t, money, n, locale } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const currency = current?.farm.currency ?? "BDT";
  const today = farmToday();
  const month = today.slice(0, 7);
  const options = useOptions();
  // This month's marks give today's attendance; the ledger gives the money.
  const { data, reload: reloadMonth } = useStaffMonth(current?.farm.id, month);
  const { data: ledger, offline, reload: reloadLedger } = useStaffLedgers(current?.farm.id, today);
  const reload = useCallback(() => {
    reloadMonth();
    reloadLedger();
  }, [reloadMonth, reloadLedger]);
  const pull = usePull(reload);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const rows = (ledger?.staff ?? []).map((s) => ({
    s,
    balance: ledger?.ledgers[s.id]?.balance ?? 0,
    todayMark: (data?.attendance ?? []).find((a) => a.staff_id === s.id && a.att_date === today)?.status,
  }));
  const active = rows.filter((r) => r.s.active);
  // Everyone counts, also workers who left with money still owed either way.
  const due = rows.reduce((sum, r) => sum + Math.max(0, r.balance), 0);
  const advance = rows.reduce((sum, r) => sum + Math.max(0, -r.balance), 0);
  const paidThisMonth = (ledger?.payments ?? []).filter((p) => p.paid_on.startsWith(month)).reduce((sum, p) => sum + Number(p.amount), 0);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="staff">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={t("staff.title")} />
      </Appbar.Header>
      <ScrollView refreshControl={pull} contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {offline && <OfflineNote />}
          <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.primaryContainer }]}>
            <Card.Content style={{ gap: 10 }}>
              <View style={styles.totals}>
                <View style={styles.total}>
                  <Text variant="labelMedium">{t("staff.totalDue")}</Text>
                  <Text variant="titleLarge" style={{ color: due > 0 ? theme.colors.error : theme.colors.onPrimaryContainer, fontWeight: "700" }} testID="staff-due">
                    {money(due, currency)}
                  </Text>
                </View>
                <View style={styles.total}>
                  <Text variant="labelMedium">{t("staff.totalAdvance")}</Text>
                  <Text variant="titleLarge" style={{ color: advance > 0 ? (theme.dark ? "#ffd27a" : "#9a5b00") : theme.colors.onPrimaryContainer, fontWeight: "700" }} testID="staff-advance">
                    {money(advance, currency)}
                  </Text>
                </View>
              </View>
              <Text variant="bodyMedium">{t("staff.paidMonth", { amount: money(paidThisMonth, currency) })}</Text>
              <Text variant="bodyMedium">
                {t("staff.activeN", { n: n(active.length) })} · {t("staff.bill", { amount: money(active.reduce((s, r) => s + Number(r.s.monthly_salary), 0), currency) })}
              </Text>
            </Card.Content>
          </Card>
          {active.length > 0 && (
            <Button mode="contained-tonal" icon="calendar-check-outline" onPress={() => router.push("/staff/attendance")} testID="open-attendance">
              {t("staff.attendance")}
            </Button>
          )}
          {ledger && rows.length === 0 && <Text style={{ textAlign: "center", marginTop: 24, color: theme.colors.onSurfaceVariant }}>{t("staff.empty")}</Text>}
          {rows.map(({ s, balance, todayMark }) => (
            <List.Item
              key={s.id}
              title={s.name}
              description={[
                s.position ? optionLabel(options ?? null, "staff_position", s.position, locale) : "",
                s.active ? (todayMark && todayMark !== "present" ? optionLabel(options ?? null, "attendance_status", todayMark, locale) : s.join_date <= today ? t("staff.presentToday") : "") : t("staff.inactive"),
              ]
                .filter(Boolean)
                .join(" · ")}
              onPress={() => router.push({ pathname: "/staff/[id]", params: { id: s.id } })}
              left={(pp) => <List.Icon {...pp} icon="account-hard-hat-outline" color={todayMark === "absent" ? theme.colors.error : pp.color} />}
              right={() => <StaffBalance balance={balance} currency={currency} />}
              style={[styles.item, { backgroundColor: theme.colors.elevation.level1, opacity: s.active ? 1 : 0.6 }]}
              testID={`staff-row-${s.name}`}
            />
          ))}
        </View>
      </ScrollView>
      <FAB icon="plus" label={t("staff.add")} style={styles.fab} onPress={() => router.push("/record/staff")} testID="add-staff" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 96 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 8 },
  card: { borderRadius: 20 },
  item: { borderRadius: 16 },
  totals: { flexDirection: "row", gap: 12 },
  total: { flex: 1, gap: 2 },
  fab: { position: "absolute", right: 16, bottom: 16 },
});
