import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Icon, Text, useTheme } from "react-native-paper";
import { FadeIn } from "./motion";

/**
 * A friendly "nothing here yet" panel: a big picture-icon in a soft circle,
 * a short title, one line of help and (usually) the button that fixes it.
 */
export function EmptyState({ icon, title, body, action, testID }: { icon: string; title: string; body?: string; action?: ReactNode; testID?: string }) {
  const theme = useTheme();
  return (
    <FadeIn style={styles.box}>
      <View testID={testID} style={styles.inner}>
        <View style={[styles.halo, { backgroundColor: theme.colors.secondaryContainer }]}>
          <View style={[styles.circle, { backgroundColor: theme.colors.primaryContainer }]}>
            <Icon source={icon} size={48} color={theme.colors.onPrimaryContainer} />
          </View>
        </View>
        <Text variant="titleMedium" style={styles.center}>
          {title}
        </Text>
        {body ? (
          <Text variant="bodyMedium" style={[styles.center, { color: theme.colors.onSurfaceVariant }]}>
            {body}
          </Text>
        ) : null}
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  box: { paddingVertical: 32, paddingHorizontal: 16 },
  inner: { alignItems: "center", gap: 8 },
  halo: { width: 128, height: 128, borderRadius: 64, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  circle: { width: 96, height: 96, borderRadius: 48, alignItems: "center", justifyContent: "center" },
  center: { textAlign: "center", maxWidth: 320 },
  action: { marginTop: 12, alignSelf: "stretch", alignItems: "center" },
});
