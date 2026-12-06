// Gentle motion without extra libraries: cards fade up when they appear,
// skeleton blocks pulse while data loads, a tick pops when a step is done.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type DimensionValue, type ViewStyle } from "react-native";
import { useTheme } from "react-native-paper";
import { RADIUS } from "@/lib/theme";

let reduce = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((v) => (reduce = v))
  .catch(() => {});

/** Fades and slides its children up a little when first shown. `index` staggers a list. */
export function FadeIn({ children, index = 0, style }: { children: ReactNode; index?: number; style?: ViewStyle }) {
  const v = useState(() => new Animated.Value(reduce ? 1 : 0))[0];
  useEffect(() => {
    if (reduce) return;
    const a = Animated.timing(v, { toValue: 1, duration: 260, delay: Math.min(index, 6) * 50, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, index]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** A pulsing grey block that stands in for text or a card while it loads. */
export function Skeleton({ width = "100%", height = 16, radius = RADIUS.sm, style }: { width?: DimensionValue; height?: number; radius?: number; style?: ViewStyle }) {
  const theme = useTheme();
  const v = useState(() => new Animated.Value(0.5))[0];
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.5, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: theme.colors.surfaceVariant, opacity: v }, style]} />;
}

/** A few list rows' worth of skeletons (avatar + two lines). */
export function SkeletonList({ rows = 4, testID }: { rows?: number; testID?: string }) {
  return (
    <View style={styles.list} testID={testID} accessibilityLabel="loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton width={44} height={44} radius={RADIUS.sm} />
          <View style={styles.lines}>
            <Skeleton width="60%" height={16} />
            <Skeleton width="35%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Scales its child in with a small bounce whenever `on` turns true (and on first show with `onMount`). */
export function Pop({ on, onMount, children }: { on: boolean; onMount?: boolean; children: ReactNode }) {
  const v = useState(() => new Animated.Value(1))[0];
  const was = useRef(onMount ? false : on);
  useEffect(() => {
    if (on && !was.current && !reduce) {
      v.setValue(0.4);
      Animated.spring(v, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }).start();
    }
    was.current = on;
  }, [on, v]);
  return <Animated.View style={{ transform: [{ scale: v }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  list: { gap: 16, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  lines: { flex: 1, gap: 8 },
});
