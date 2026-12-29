import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { Button, Icon, Text, useTheme } from "react-native-paper";
import { Screen } from "@/components/screen";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";

/** Signed in, but there is no farm to open: it could not be loaded, or it is suspended. */
export default function NoFarm() {
  const { t } = usePrefs();
  const theme = useTheme();
  const { blocked, reload, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const suspended = blocked?.why === "suspended";

  const again = async () => {
    setBusy(true);
    await reload();
    setBusy(false);
  };

  return (
    <Screen testID="no-farm">
      <View style={styles.body}>
        <Icon source={suspended ? "lock-outline" : "cloud-off-outline"} size={48} color={theme.colors.primary} />
        <Text variant="headlineSmall" style={styles.center} accessibilityRole="header">
          {t(suspended ? "noFarm.suspendedTitle" : "noFarm.failedTitle")}
        </Text>
        <Text variant="bodyLarge" style={[styles.center, { color: theme.colors.onSurfaceVariant }]}>
          {suspended ? t("noFarm.suspendedBody", { farm: blocked.farms.join(", ") }) : t("noFarm.failedBody")}
        </Text>
        <Button mode="contained" icon="refresh" onPress={again} loading={busy} disabled={busy} testID="no-farm-retry">
          {t("common.retry")}
        </Button>
        {suspended && (
          <Button mode="outlined" icon="email-outline" onPress={() => Linking.openURL("mailto:support@farmflows.app").catch(() => {})}>
            support@farmflows.app
          </Button>
        )}
        <Button mode="text" onPress={signOut} disabled={busy}>
          {t("noFarm.signOut")}
        </Button>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  center: { textAlign: "center" },
});
