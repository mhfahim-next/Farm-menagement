import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, IconButton, List, Text, useTheme } from "react-native-paper";
import { RecordMenu } from "@/components/record-menu";
import { StaffBalance, balanceText, useBalanceColors } from "@/components/staff-balance";
import { useOptions, useStaffLedgers, useStaffMonth } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { optionLabel } from "@/lib/options";
import { usePrefs } from "@/lib/prefs";
import { shiftMonth } from "@/lib/records";
import { useSession } from "@/lib/session";
import { useRemove } from "@/lib/outbox";
import { useToast } from "@/lib/toast";
import { usePull } from "@/components/pull";

/** One worker: where their account stands now, month by month, the payments made and days not present. */
export default function StaffMemberPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, n, money, date, month: monthName, locale } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const currency = current?.farm.currency ?? "BDT";
  const options = useOptions();
  const toast = useToast();
  const remove = useRemove();
  const colorsFor = useBalanceColors();
  const today = farmToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { data: ledgerData, reload: reloadLedger } = useStaffLedgers(current?.farm.id, today);
  const { data, reload: reloadMonth } = useStaffMonth(current?.farm.id, month);
  const reload = useCallback(() => {
    reloadLedger();
    reloadMonth();
  }, [reloadLedger, reloadMonth]);
  const pull = usePull(reload);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  const s = (ledgerData?.staff ?? []).find((x) => x.id === id);
  const ledger = ledgerData?.ledgers[id];
  const balance = ledger?.balance ?? 0;
  const marks = (data?.attendance ?? []).filter((a) => a.staff_id === id && a.status !== "present").sort((a, b) => b.att_date.localeCompare(a.att_date));
  const pays = (ledgerData?.payments ?? [])
    .filter((x) => x.staff_id === id)
    .sort((a, b) => b.paid_on.localeCompare(a.paid_on))
    .slice(0, 60);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/staff"));
  const pay = (type: "salary" | "advance") =>
    router.push({ pathname: "/record/staff-pay", params: { staff: id, month: today.slice(0, 7), type, amount: type === "salary" && balance > 0 ? String(balance) : "" } });
  const fmt = (v: number) => money(v, currency);
  const big = colorsFor(balance);

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="staff-member">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={s?.name ?? ""} />
        {s ? <Appbar.Action icon="pencil-outline" onPress={() => router.push({ pathname: "/record/staff", params: { id } })} accessibilityLabel={t("rec.edit")} testID="staff-edit" /> : null}
      </Appbar.Header>
      <ScrollView refreshControl={pull} contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          {s && ledger && (
            <>
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {[s.position ? optionLabel(options ?? null, "staff_position", s.position, locale) : "", t(`staff.sec.${s.module}` as "staff.sec.both"), s.phone ?? "", t("staff.joined", { date: date(s.join_date) })]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>

              <Card mode="contained" style={[styles.card, { backgroundColor: big.bg }]}>
                <Card.Content style={{ gap: 4 }}>
                  <Text variant="labelLarge" style={{ color: big.fg }}>
                    {t("staff.nowStanding")}
                  </Text>
                  <Text variant="headlineMedium" style={{ color: big.fg, fontWeight: "700" }} testID="staff-balance">
                    {balanceText(balance, t, fmt)}
                  </Text>
                  <Text variant="bodyMedium" style={{ color: big.fg }}>
                    {balance > 0 ? t("staff.dueExplain", { name: s.name }) : balance < 0 ? t("staff.advanceExplain", { name: s.name }) : t("staff.settledExplain")}
                  </Text>
                  <Text variant="bodySmall" style={{ color: big.fg, marginTop: 4 }}>
                    {t("staff.salary")}: {fmt(Number(s.monthly_salary))} · {t("staff.countedFrom", { month: monthName(ledger.start) })}
                  </Text>
                </Card.Content>
              </Card>

              <View style={styles.buttons}>
                <Button mode="contained" icon="cash-check" onPress={() => pay("salary")} style={styles.flex} contentStyle={{ height: 48 }} testID="staff-pay-salary">
                  {t("staff.paySalary")}
                </Button>
                <Button mode="outlined" icon="cash-fast" onPress={() => pay("advance")} style={styles.flex} contentStyle={{ height: 48 }} testID="staff-pay-advance">
                  {t("staff.payAdvance")}
                </Button>
              </View>

              <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
                <Card.Title title={t("staff.ledgerTitle")} subtitle={t("staff.currentMonthNote")} subtitleNumberOfLines={2} titleVariant="titleMedium" />
                {[...ledger.months].reverse().map((m) => (
                  <List.Item
                    key={m.month}
                    title={`${monthName(m.month)}${m.current ? ` (${t("staff.running")})` : ""}`}
                    description={[
                      t("staff.earnedPaid", { earned: fmt(m.earned), paid: fmt(m.paid) }),
                      m.absent || m.halfDays ? t("staff.absentLine", { absent: n(m.absent), half: n(m.halfDays), amount: fmt(m.deduction) }) : "",
                      m.bonus ? `${t("staff.bonus")} ${fmt(m.bonus)}` : "",
                    ]
                      .filter(Boolean)
                      .join("\n")}
                    descriptionNumberOfLines={3}
                    onPress={() => setMonth(m.month)}
                    right={() => <StaffBalance balance={m.closing} currency={currency} />}
                    testID={`ledger-${m.month}`}
                  />
                ))}
                <List.Item title={t("staff.openingRow")} description={t("staff.openingRowHint")} right={() => <StaffBalance balance={ledger.opening} currency={currency} />} />
              </Card>

              <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
                <Card.Title title={t("staff.payments")} titleVariant="titleMedium" />
                {pays.length === 0 ? (
                  <Card.Content>
                    <Text style={{ color: theme.colors.onSurfaceVariant }}>{t("staff.noPaymentsYet")}</Text>
                  </Card.Content>
                ) : (
                  pays.map((x) => (
                    <List.Item
                      key={x.id}
                      title={`${t(`staff.type.${x.pay_type}`)} · ${fmt(Number(x.amount))}`}
                      description={[date(x.paid_on), t("staff.forMonth", { month: monthName(x.pay_month.slice(0, 7)) }), x.note ?? ""].filter(Boolean).join(" · ")}
                      left={(pp) => <List.Icon {...pp} icon="cash" />}
                      right={() => (
                        <RecordMenu
                          onDelete={async () => {
                            const r = await remove("staff_payments", x.id, `${t("rec.delete")} · ${fmt(Number(x.amount))}`);
                            toast(r.error ? `${t("common.error")} ${r.error}` : r.queued ? t("entry.queued") : t("rec.deleted"));
                            reload();
                          }}
                        />
                      )}
                    />
                  ))
                )}
              </Card>

              <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]}>
                <View style={styles.monthRow}>
                  <IconButton icon="chevron-left" onPress={() => setMonth(shiftMonth(month, -1))} accessibilityLabel={t("staff.prevMonth")} testID="month-prev" />
                  <Text variant="titleMedium" testID="staff-month">
                    {t("staff.marks")} · {monthName(month)}
                  </Text>
                  <IconButton icon="chevron-right" disabled={month >= today.slice(0, 7)} onPress={() => setMonth(shiftMonth(month, 1))} accessibilityLabel={t("staff.nextMonth")} testID="month-next" />
                </View>
                {marks.length === 0 ? (
                  <Card.Content>
                    <Text style={{ color: theme.colors.onSurfaceVariant, paddingBottom: 12 }}>{t("staff.noMarks")}</Text>
                  </Card.Content>
                ) : (
                  marks.map((m) => (
                    <List.Item key={m.att_date} title={optionLabel(options ?? null, "attendance_status", m.status, locale)} description={[date(m.att_date), m.note ?? ""].filter(Boolean).join(" · ")} />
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
  buttons: { flexDirection: "row", gap: 8 },
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
});
