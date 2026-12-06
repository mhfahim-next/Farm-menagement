import * as WebBrowser from "expo-web-browser";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Button, Card, Icon, IconButton, Text, useTheme } from "react-native-paper";
import { ApprovalBanner } from "@/components/approval-banner";
import { HomeHeader } from "@/components/home-header";
import { InviteCards } from "@/components/invite-card";
import { FadeIn, Skeleton } from "@/components/motion";
import { WeekTrend } from "@/components/week-trend";
import { ReminderItem } from "@/components/reminder-item";
import { StartChecklist } from "@/components/start-checklist";
import { TodayEntry } from "@/components/today-entry";
import { SyncBar } from "@/components/sync-bar";
import { useReminders } from "@/lib/reminders";
import { useCached } from "@/lib/cache";
import { fetchToday, isManager, isStaff, useAnimals, useBuyers, useFlocks, type Animal, type Flock, type Today } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { siteLink } from "@/lib/env";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { getItem, KEYS, setItem } from "@/lib/storage";
import { RADIUS } from "@/lib/theme";

type Summary = { cattle: number; goats: number; birds: number; milk: number; eggs: number };

/** Today on the farm at a glance. */
export default function Home() {
  const { t, n, locale } = usePrefs();
  const theme = useTheme();
  const { current, profile, restored, clearRestored } = useSession();
  const farm = current?.farm;
  const reminders = useReminders(farm?.id, locale);
  const { reload: reloadReminders } = reminders;
  const [refreshing, setRefreshing] = useState(false);
  const [webHidden, setWebHidden] = useState(() => getItem(KEYS.webCardHidden) === "1");
  const manager = isManager(current?.role);
  const buyers = useBuyers(manager ? farm?.id : undefined);
  // From the same copies the other screens keep (so they work without internet too).
  const day = farmToday();
  const birdsFarm = Boolean(farm?.has_layer || farm?.has_broiler);
  const animals = useAnimals(farm?.id);
  const flocks = useFlocks(birdsFarm ? farm?.id : undefined);
  const todayData = useCached(farm ? `today.${farm.id}.${day}.${Number(Boolean(farm.has_dairy))}${Number(birdsFarm)}` : null, () => fetchToday(farm!.id, day, Boolean(farm!.has_dairy), birdsFarm));
  const { reload: reloadAnimals } = animals;
  const { reload: reloadFlocks } = flocks;
  const { reload: reloadToday } = todayData;
  const summary = useMemo(() => summarize(animals.data, birdsFarm ? flocks.data : [], todayData.data), [animals.data, flocks.data, todayData.data, birdsFarm]);

  const load = useCallback(async () => {
    await Promise.all([reloadAnimals(), reloadFlocks(), reloadToday()]);
  }, [reloadAnimals, reloadFlocks, reloadToday]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
      reloadReminders();
    }, [load, reloadReminders]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load().catch(() => {}), reloadReminders()]);
    setRefreshing(false);
  };

  if (!farm || !current) return null;
  const staff = isStaff(current.role);
  const hasAnimalSide = Boolean(farm.has_dairy || farm.has_fattening || farm.has_goat);
  const first = profile?.full_name?.trim().split(/\s+/)[0];
  const stats: { show: boolean; icon: string; label: string; value: string }[] = [
    { show: farm.has_dairy || farm.has_fattening, icon: "cow", label: t("home.cattle"), value: summary ? n(summary.cattle) : "…" },
    { show: farm.has_goat, icon: "sheep", label: t("home.goats"), value: summary ? n(summary.goats) : "…" },
    { show: farm.has_layer || farm.has_broiler, icon: "bird", label: t("home.birds"), value: summary ? n(summary.birds) : "…" },
    { show: farm.has_dairy, icon: "water-outline", label: t("home.milkToday"), value: summary ? t("home.litres", { n: Math.round(summary.milk * 10) / 10 }) : "…" },
    { show: farm.has_layer, icon: "egg-outline", label: t("home.eggsToday"), value: summary ? n(summary.eggs) : "…" },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[theme.colors.primary]} />}
      testID="home"
    >
      <HomeHeader farm={farm.name} name={first} avatar={profile?.avatar_url} day={day} />
      <View style={styles.inner}>

        <View style={styles.sync}>
          {restored && (
            <Card mode="contained" style={{ borderRadius: RADIUS.md, backgroundColor: theme.colors.primaryContainer }} testID="deletion-cancelled">
              <Card.Content>
                <Text variant="bodyMedium" style={{ color: theme.colors.onPrimaryContainer }}>
                  {t("profile.deletionCancelled")}
                </Text>
              </Card.Content>
              <Card.Actions>
                <Button compact onPress={clearRestored}>
                  {t("sync.ok")}
                </Button>
              </Card.Actions>
            </Card>
          )}
          <SyncBar />
          <InviteCards />
          <ApprovalBanner />
        </View>

        {staff && (
          <View style={styles.section}>
            <TodayEntry today={todayData.data} flocks={flocks.data ?? []} dairy={Boolean(farm.has_dairy)} layer={Boolean(farm.has_layer || farm.has_broiler)} />
          </View>
        )}

        {manager && (
          <View style={styles.section}>
            <StartChecklist
              farmId={farm.id}
              dairy={Boolean(farm.has_dairy)}
              birds={birdsFarm}
              animals={hasAnimalSide}
              hasAnimals={(animals.data ?? []).length > 0}
              hasFlocks={(flocks.data ?? []).length > 0}
              hasBuyers={(buyers.data ?? []).length > 0}
              wroteToday={Boolean(todayData.data && (todayData.data.sessions.length > 0 || todayData.data.flocks.length > 0))}
            />
          </View>
        )}

        {reminders.data && (
          <FadeIn index={1}>
          <Card mode="contained" style={[styles.coming, { backgroundColor: theme.colors.elevation.level1 }]} testID="today-work">
            <Card.Title
              title={reminders.data.open.length ? t("home.work", { n: reminders.data.open.length }) : t("rem.allClear")}
              titleVariant="titleMedium"
              left={(p) => <Icon {...p} source={reminders.data?.open.length ? "bell-ring-outline" : "check-decagram-outline"} color={theme.colors.primary} />}
            />
            {reminders.data.open.slice(0, 3).map((r) => (
              <ReminderItem key={r.key} r={r} />
            ))}
            {reminders.data.open.length > 0 && (
              <Card.Actions>
                <Button mode="text" onPress={() => router.push("/reminders")} testID="see-all-reminders">
                  {t("home.seeAll")}
                </Button>
              </Card.Actions>
            )}
          </Card>
          </FadeIn>
        )}

        <View style={styles.grid}>
          {stats
            .filter((s) => s.show)
            .map((s, i) => (
              <FadeIn key={s.label} index={i + 2} style={styles.stat}>
              <Card mode="contained" style={[styles.statCard, { backgroundColor: theme.colors.elevation.level2 }]}>
                <Card.Content style={styles.statBody}>
                  <View style={[styles.statIcon, { backgroundColor: theme.colors.primaryContainer }]}>
                    <Icon source={s.icon} size={22} color={theme.colors.onPrimaryContainer} />
                  </View>
                  {summary ? (
                    <Text variant="headlineMedium" style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                      {s.value}
                    </Text>
                  ) : (
                    <Skeleton width={64} height={32} />
                  )}
                  <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
                    {s.label}
                  </Text>
                </Card.Content>
              </Card>
              </FadeIn>
            ))}
        </View>

        <FadeIn index={6} style={styles.section}>
          <WeekTrend farmId={farm.id} today={day} dairy={Boolean(farm.has_dairy)} layer={Boolean(farm.has_layer)} />
        </FadeIn>

        {!webHidden && (
        <Card mode="outlined" style={styles.coming} testID="web-card">
          <Card.Title
            title={t("home.comingTitle")}
            titleVariant="titleMedium"
            left={(p) => <Icon {...p} source="monitor-cellphone" color={theme.colors.primary} />}
            right={(p) => (
              <IconButton
                {...p}
                icon="close"
                accessibilityLabel={t("home.hideCard")}
                onPress={() => {
                  setItem(KEYS.webCardHidden, "1");
                  setWebHidden(true);
                }}
                testID="web-card-hide"
              />
            )}
          />
          <Card.Content>
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {t("home.comingBody")}
            </Text>
          </Card.Content>
          <Card.Actions>
            <Button mode="contained-tonal" icon="open-in-new" onPress={() => WebBrowser.openBrowserAsync(siteLink("/dashboard"))}>
              {t("home.openWeb")}
            </Button>
          </Card.Actions>
        </Card>
        )}
      </View>
    </ScrollView>
  );
}

function summarize(animals: Animal[] | null, flocks: Flock[] | null, today: Today | null): Summary | null {
  if (!animals && !flocks && !today) return null;
  const active = (animals ?? []).filter((a) => a.status === "active");
  return {
    cattle: active.filter((a) => (a.species ?? "cattle") === "cattle").length,
    goats: active.filter((a) => a.species === "goat" || a.species === "sheep").length,
    birds: (flocks ?? []).reduce((s, f) => s + Number(f.birds), 0),
    milk: today?.litres ?? 0,
    eggs: today?.eggs ?? 0,
  };
}

const styles = StyleSheet.create({
  content: { paddingBottom: 32 },
  inner: { width: "100%", maxWidth: 760, alignSelf: "center", paddingHorizontal: 20 },
  section: { marginTop: 20 },
  sync: { marginTop: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 20 },
  stat: { flexGrow: 1, flexBasis: "46%" },
  statCard: { borderRadius: RADIUS.lg },
  statBody: { gap: 4 },
  statIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  statValue: { fontVariant: ["tabular-nums"] },
  coming: { marginTop: 20, borderRadius: RADIUS.lg },
});
