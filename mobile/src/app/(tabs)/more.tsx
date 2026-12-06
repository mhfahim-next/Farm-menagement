import Constants from "expo-constants";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Avatar, Button, Chip, Dialog, Divider, List, Portal, RadioButton, SegmentedButtons, Switch, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LanguageToggle } from "@/components/language-toggle";
import { siteLink, sitePage } from "@/lib/env";
import { useOfflineDownload } from "@/lib/offline";
import { disableNotifications, enableNotifications, notifyOn, notifySupported } from "@/lib/notify";
import { useToast } from "@/lib/toast";
import { usePrefs, type ThemeMode } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { RADIUS } from "@/lib/theme";

/** Account, farm switcher, language, theme, links and sign out. */
export default function More() {
  const { t, themeMode, setThemeMode, locale, date } = usePrefs();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const s = useSession();
  const [confirm, setConfirm] = useState(false);
  const [notify, setNotify] = useState(notifyOn);
  const toast = useToast();
  const offline = useOfflineDownload(s.current, locale);
  const when = (at: number) => {
    const d = new Date(at);
    const pad = (x: number) => String(x).padStart(2, "0");
    return `${date(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, true)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const downloadNow = async () => {
    const r = await offline.download(true);
    toast(r.ok ? t("offline.done") : r.error ? t("offline.failed", { error: r.error }) : t("offline.noNet"));
  };
  const toggleNotify = async (on: boolean) => {
    if (!on) {
      await disableNotifications();
      return setNotify(false);
    }
    const ok = await enableNotifications(t("notify.channel"));
    setNotify(ok);
    if (!ok) toast(t("notify.denied"));
  };
  const email = s.session?.user.email ?? "";
  const name = s.profile?.full_name || email;
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const manager = s.current?.role === "owner" || s.current?.role === "manager";
  const notVet = s.current?.role !== "vet";
  const plan = s.current?.farm.plan;
  const chevron = (p: { color: string; style?: object }) => <List.Icon {...p} icon="chevron-right" />;
  const external = (p: { color: string; style?: object }) => <List.Icon {...p} icon="open-in-new" />;
  const open = (path: string) => WebBrowser.openBrowserAsync(siteLink(path));
  const openPage = (path: string) => WebBrowser.openBrowserAsync(sitePage(path, locale));

  return (
    <ScrollView style={{ backgroundColor: theme.colors.background }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]} testID="more">
      <View style={styles.inner}>
        <Text variant="headlineSmall" accessibilityRole="header" style={styles.title}>
          {t("more.title")}
        </Text>

        <View style={[styles.account, { backgroundColor: theme.colors.elevation.level2 }]}>
          {s.profile?.avatar_url ? <Avatar.Image size={48} source={{ uri: s.profile.avatar_url }} /> : <Avatar.Text size={48} label={initials || "?"} />}
          <View style={styles.flex}>
            <Text variant="titleMedium" numberOfLines={1}>
              {name}
            </Text>
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={1}>
              {email}
            </Text>
            {s.current && (
              <View style={styles.chips}>
                <Chip icon="account-outline" testID="role-chip">
                  {t(`role.${s.current.role}`)}
                </Chip>
                <Chip icon="star-outline" testID="plan-chip">
                  {t("home.planBadge", { plan: plan === "free" || plan === "pro" || plan === "business" ? t(`plan.name.${plan}`) : (plan ?? "") })}
                </Chip>
              </View>
            )}
          </View>
        </View>

        {s.memberships.length > 1 && (
          <List.Section>
            <List.Subheader>{t("more.switchFarm")}</List.Subheader>
            <RadioButton.Group value={s.current?.farm.id ?? ""} onValueChange={s.setCurrentFarm}>
              {s.memberships.map((m) => (
                <RadioButton.Item key={m.farm.id} value={m.farm.id} label={`${m.farm.name} · ${t(`role.${m.role}`)}`} position="leading" labelStyle={styles.left} />
              ))}
            </RadioButton.Group>
          </List.Section>
        )}

        <List.Section>
          <List.Subheader>{t("more.farm")}</List.Subheader>
          {s.profile?.account_type === "doctor" && (
            <List.Item title={t("doc.title")} description={t("doc.menuHint")} left={(p) => <List.Icon {...p} icon="stethoscope" />} right={chevron} onPress={() => router.push("/doctor")} testID="open-doctor" />
          )}
          {manager && (
            <List.Item title={t("settings.title")} description={s.current?.farm.name} left={(p) => <List.Icon {...p} icon="barn" />} right={chevron} onPress={() => router.push("/settings")} testID="open-settings" />
          )}
          <List.Item title={t("tools.team")} left={(p) => <List.Icon {...p} icon="account-group-outline" />} right={chevron} onPress={() => router.push("/team")} testID="open-team" />
          <List.Item title={t("settings.newFarm")} left={(p) => <List.Icon {...p} icon="plus-circle-outline" />} right={chevron} onPress={() => router.push("/record/farm")} testID="open-new-farm" />
        </List.Section>

        <List.Section>
          <List.Subheader>{t("more.sec.farmWork")}</List.Subheader>
          {(s.current?.farm.has_dairy || s.current?.farm.has_goat) && (
            <List.Item title={t("pregnancy.title")} description={t("pregnancy.menuHint")} left={(p) => <List.Icon {...p} icon="heart-pulse" />} right={chevron} onPress={() => router.push("/pregnancy")} testID="open-pregnancy" />
          )}
          {(s.current?.farm.has_dairy || s.current?.farm.has_fattening) && (
            <List.Item title={t("feed.title")} description={t("feed.menuHint")} left={(p) => <List.Icon {...p} icon="grass" />} right={chevron} onPress={() => router.push("/feed")} testID="open-feed" />
          )}
          {notVet && (
            <List.Item title={t("tools.reports")} left={(p) => <List.Icon {...p} icon="chart-bar" />} right={chevron} onPress={() => router.push("/reports")} testID="open-reports" />
          )}
          {notVet && <List.Item title={t("tools.stock")} left={(p) => <List.Icon {...p} icon="warehouse" />} right={chevron} onPress={() => router.push("/stock")} testID="open-stock" />}
          {manager && (
            <List.Item title={t("tools.staff")} left={(p) => <List.Icon {...p} icon="account-hard-hat-outline" />} right={chevron} onPress={() => router.push("/staff")} testID="open-staff" />
          )}
          {(manager || s.current?.role === "vet") && (
            <List.Item title={t("appr.title")} left={(p) => <List.Icon {...p} icon="clipboard-check-outline" />} right={chevron} onPress={() => router.push("/approvals")} testID="open-approvals" />
          )}
          {manager && (
            <List.Item title={t("act.title")} description={t("act.menuHint")} left={(p) => <List.Icon {...p} icon="history" />} right={chevron} onPress={() => router.push("/activity")} testID="open-activity" />
          )}
          <List.Item title={t("tools.title")} description={t("tools.menuHint")} left={(p) => <List.Icon {...p} icon="calculator-variant-outline" />} right={chevron} onPress={() => router.push("/tools")} testID="open-tools" />
          {s.current && notVet && (
            <List.Item title={t("ai.title")} description={t("ai.menuHint")} left={(p) => <List.Icon {...p} icon="microphone-message" />} right={chevron} onPress={() => router.push("/assistant")} testID="open-assistant-more" />
          )}
        </List.Section>

        <List.Section>
          <List.Subheader>{t("more.sec.learn")}</List.Subheader>
          <List.Item title={t("dis.title")} description={t("dis.menuHint")} left={(p) => <List.Icon {...p} icon="medical-bag" />} right={chevron} onPress={() => router.push("/diseases")} testID="open-diseases" />
          {notVet && (
            <List.Item title={t("vets.title")} description={t("vets.menuHint")} left={(p) => <List.Icon {...p} icon="stethoscope" />} right={chevron} onPress={() => router.push("/doctors")} testID="open-doctors" />
          )}
          <List.Item title={t("community.title")} description={t("community.menuHint")} left={(p) => <List.Icon {...p} icon="forum-outline" />} right={chevron} onPress={() => router.push("/community")} testID="open-community" />
          <List.Item title={t("blog.title")} description={t("blog.menuHint")} left={(p) => <List.Icon {...p} icon="newspaper-variant-outline" />} right={chevron} onPress={() => router.push("/blog")} testID="open-blog" />
          <List.Item title={t("changelog.nav")} description={t("changelog.menuHint")} left={(p) => <List.Icon {...p} icon="star-shooting-outline" />} right={chevron} onPress={() => router.push("/changelog")} testID="open-changelog" />
          <List.Item title={t("more.help")} left={(p) => <List.Icon {...p} icon="lifebuoy" />} right={external} onPress={() => openPage("/contact")} />
        </List.Section>

        <List.Section>
          <List.Subheader>{t("more.sec.settings")}</List.Subheader>
          <List.Item title={t("profile.title")} description={t("profile.hint")} left={(p) => <List.Icon {...p} icon="account-cog-outline" />} right={chevron} onPress={() => router.push("/profile")} testID="open-profile" />
          {notifySupported && (
            <List.Item
              title={t("notify.toggle")}
              description={t("notify.toggleHint")}
              descriptionNumberOfLines={3}
              left={(p) => <List.Icon {...p} icon="bell-ring-outline" />}
              right={() => <Switch value={notify} onValueChange={toggleNotify} testID="notify-toggle" />}
            />
          )}
          <List.Subheader>{t("more.language")}</List.Subheader>
          <View style={styles.pad}>
            <LanguageToggle />
          </View>
          <List.Subheader>{t("more.theme")}</List.Subheader>
          <View style={styles.pad}>
            <SegmentedButtons
              value={themeMode}
              onValueChange={(v) => setThemeMode(v as ThemeMode)}
              buttons={[
                { value: "system", label: t("more.theme.system"), icon: "theme-light-dark" },
                { value: "light", label: t("more.theme.light"), icon: "white-balance-sunny" },
                { value: "dark", label: t("more.theme.dark"), icon: "weather-night" },
              ]}
            />
          </View>
        </List.Section>

        {s.current && (
          <View style={[styles.offline, { backgroundColor: theme.colors.elevation.level1 }]} testID="offline-card">
            <Text variant="titleSmall">{t("offline.title")}</Text>
            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
              {t("offline.body", { days: offline.meta?.days ?? 365 })}
            </Text>
            <View style={styles.offlineRow}>
              <Text variant="bodySmall" style={[styles.flex, { color: theme.colors.onSurfaceVariant }]} testID="offline-when">
                {offline.meta ? t("offline.updated", { when: when(offline.meta.at) }) : t("offline.never")}
              </Text>
              <Button mode="contained-tonal" icon="download-outline" onPress={downloadNow} loading={offline.busy} disabled={offline.busy} testID="offline-download">
                {offline.busy ? t("offline.updating") : t("offline.update")}
              </Button>
            </View>
          </View>
        )}

        <List.Section>
          <List.Subheader>{t("more.website")}</List.Subheader>
          <List.Item title={t("more.openWeb")} left={(p) => <List.Icon {...p} icon="web" />} right={external} onPress={() => open("/dashboard")} />
          <List.Item title={t("more.privacy")} left={(p) => <List.Icon {...p} icon="shield-lock-outline" />} right={external} onPress={() => openPage("/privacy")} />
          <List.Item title={t("more.terms")} left={(p) => <List.Icon {...p} icon="file-document-outline" />} right={external} onPress={() => openPage("/terms")} />
          <List.Item title={t("profile.deleteTitle")} description={t("more.deleteHint")} left={(p) => <List.Icon {...p} icon="account-remove-outline" />} right={chevron} onPress={() => router.push("/profile")} testID="open-delete-account" />
        </List.Section>
        <Divider />
        <Button mode="outlined" icon="logout" textColor={theme.colors.error} style={styles.logout} contentStyle={styles.tall} onPress={() => setConfirm(true)} testID="logout">
          {t("more.logout")}
        </Button>
        <Text variant="bodySmall" style={[styles.version, { color: theme.colors.onSurfaceVariant }]}>
          FarmFlows · {t("more.version", { v: Constants.expoConfig?.version ?? "1.0.0" })}
        </Text>
      </View>

      <Portal>
        <Dialog visible={confirm} onDismiss={() => setConfirm(false)}>
          <Dialog.Title>{t("more.logout")}</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyMedium">{t("more.logoutConfirm")}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(false)}>{t("common.cancel")}</Button>
            <Button
              onPress={() => {
                setConfirm(false);
                s.signOut();
              }}
              testID="logout-confirm"
            >
              {t("more.logout")}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  offline: { borderRadius: RADIUS.md, padding: 16, gap: 8, marginTop: 4, marginBottom: 8 },
  offlineRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center" },
  title: { paddingHorizontal: 4, marginBottom: 12 },
  account: { flexDirection: "row", alignItems: "center", gap: 16, padding: 16, borderRadius: RADIUS.lg },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  flex: { flex: 1 },
  left: { textAlign: "left" },
  pad: { paddingHorizontal: 16, paddingBottom: 8 },
  logout: { marginTop: 24 },
  tall: { height: 48 },
  version: { textAlign: "center", marginTop: 16 },
});
