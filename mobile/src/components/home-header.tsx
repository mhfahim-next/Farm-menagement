import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Avatar, Icon, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOutbox } from "@/lib/outbox";
import { usePrefs } from "@/lib/prefs";

/**
 * The top of Home: a green band with the farm's name, today's date, the
 * greeting, whether everything is sent, and the person's picture (opens Profile).
 */
export function HomeHeader({ farm, name, avatar, day }: { farm: string; name: string | undefined; avatar: string | null | undefined; day: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t, n, date } = usePrefs();
  const { waiting } = useOutbox();
  const [from, to] = theme.dark ? ["#005138", "#00281A"] : [theme.colors.primary, "#00432F"];
  const fg = theme.dark ? theme.colors.onPrimaryContainer : theme.colors.onPrimary;
  const soft = "rgba(255,255,255,0.16)";
  const initial = (name ?? farm).trim().charAt(0).toUpperCase() || "F";
  return (
    <View style={[styles.band, { paddingTop: insets.top + 16, backgroundImage: `linear-gradient(145deg, ${from}, ${to})`, backgroundColor: from }]} testID="home-header">
      {/* Two soft circles for depth, like light through a barn door. */}
      <View pointerEvents="none" style={[styles.blob, styles.blobA, { backgroundColor: soft }]} />
      <View pointerEvents="none" style={[styles.blob, styles.blobB, { backgroundColor: soft }]} />
      <View style={styles.inner}>
        <View style={styles.top}>
          <View style={styles.flex}>
            <Text variant="labelLarge" style={{ color: fg, opacity: 0.85 }} numberOfLines={1}>
              {date(day)}
            </Text>
            <Text variant="headlineSmall" style={{ color: fg }} accessibilityRole="header" numberOfLines={1} testID="home-hello">
              {name ? t("home.hello", { name }) : t("home.helloNoName")}
            </Text>
          </View>
          <Pressable onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel={t("home.profile")} hitSlop={8} testID="home-avatar">
            {avatar ? (
              <Avatar.Image size={48} source={{ uri: avatar }} style={[styles.avatar, { borderColor: soft }]} />
            ) : (
              <Avatar.Text size={48} label={initial} style={[styles.avatar, { backgroundColor: soft, borderColor: soft }]} color={fg} />
            )}
          </Pressable>
        </View>
        <View style={styles.row}>
          <View style={[styles.pill, { backgroundColor: soft }]}>
            <Icon source="barn" size={16} color={fg} />
            <Text variant="labelLarge" style={{ color: fg }} numberOfLines={1}>
              {farm}
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: soft }]} testID="home-sync-pill">
            <Icon source={waiting ? "cloud-upload-outline" : "cloud-check-outline"} size={16} color={fg} />
            <Text variant="labelLarge" style={{ color: fg }}>
              {waiting ? t("home.waitingN", { n: n(waiting) }) : t("home.allSent")}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { paddingHorizontal: 20, paddingBottom: 28, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: "hidden" },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 16 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, maxWidth: "100%" },
  avatar: { borderWidth: 2 },
  blob: { position: "absolute", borderRadius: 999 },
  blobA: { width: 220, height: 220, top: -90, right: -60 },
  blobB: { width: 140, height: 140, bottom: -70, left: -40 },
});
