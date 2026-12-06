import { router, type Href } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Button, Card, Icon, ProgressBar, Text, useTheme } from "react-native-paper";
import { notifyOn, notifyStore, notifySupported } from "@/lib/notify";
import { usePrefs } from "@/lib/prefs";
import { getItem, KEYS, setItem } from "@/lib/storage";
import { RADIUS } from "@/lib/theme";
import { FadeIn, Pop } from "./motion";

type Step = { key: string; label: string; done: boolean; go: Href };

/**
 * First steps for a new farm (animal, first entry, buyer, reminders). It goes
 * away by itself once everything is done, or when the person hides it.
 */
export function StartChecklist({
  farmId,
  dairy,
  birds,
  animals,
  hasAnimals,
  hasFlocks,
  hasBuyers,
  wroteToday,
}: {
  farmId: string;
  dairy: boolean;
  birds: boolean;
  animals: boolean;
  hasAnimals: boolean;
  hasFlocks: boolean;
  hasBuyers: boolean;
  wroteToday: boolean;
}) {
  const { t } = usePrefs();
  const theme = useTheme();
  const hideKey = `${KEYS.startHidden}.${farmId}`;
  const entryKey = `${KEYS.startEntryDone}.${farmId}`;
  const cheerKey = `${KEYS.startHidden}.cheer.${farmId}`;
  const [hidden, setHidden] = useState(() => getItem(hideKey) === "1");
  // The first entry counts for good, not only on the day it was written.
  const entryDone = wroteToday || getItem(entryKey) === "1";
  useSyncExternalStore(notifyStore.subscribe, notifyStore.get);
  useEffect(() => {
    if (wroteToday) setItem(entryKey, "1");
  }, [wroteToday, entryKey]);

  const steps: Step[] = [
    ...(animals ? [{ key: "animal", label: t("start.animal"), done: hasAnimals, go: "/record/animal" as Href }] : []),
    ...(birds && !animals ? [{ key: "flock", label: t("start.flock"), done: hasFlocks, go: "/record/flock" as Href }] : []),
    ...(dairy || birds ? [{ key: "entry", label: t("start.entry"), done: entryDone, go: (dairy ? "/entry/milk" : "/entry/birds") as Href }] : []),
    { key: "buyer", label: t("start.buyer"), done: hasBuyers, go: "/record/buyer" as Href },
    ...(notifySupported ? [{ key: "reminders", label: t("start.reminders"), done: notifyOn(), go: "/more" as Href }] : []),
  ];
  const done = steps.filter((s) => s.done).length;
  if (hidden) return null;
  if (done === steps.length) {
    // All done: one "well done" card (a moment worth marking), then it goes away for good.
    if (getItem(cheerKey) === "1") return null;
    return (
      <FadeIn>
        <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.primaryContainer }]} testID="start-cheer">
          <Card.Content style={styles.cheer}>
            <Pop on onMount>
              <Icon source="party-popper" size={48} color={theme.colors.onPrimaryContainer} />
            </Pop>
            <Text variant="titleLarge" style={[styles.center, { color: theme.colors.onPrimaryContainer }]}>
              {t("start.cheerTitle")}
            </Text>
            <Text variant="bodyMedium" style={[styles.center, { color: theme.colors.onPrimaryContainer }]}>
              {t("start.cheerBody")}
            </Text>
            <Button
              mode="contained"
              onPress={() => {
                setItem(cheerKey, "1");
                setHidden(true);
              }}
              testID="start-cheer-ok"
            >
              {t("sync.ok")}
            </Button>
          </Card.Content>
        </Card>
      </FadeIn>
    );
  }

  return (
    <Card mode="contained" style={[styles.card, { backgroundColor: theme.colors.elevation.level1 }]} testID="start-checklist">
      <Card.Title
        title={t("start.title")}
        subtitle={t("start.body")}
        titleVariant="titleMedium"
        left={(p) => <Icon {...p} source="rocket-launch-outline" color={theme.colors.primary} />}
        right={() => (
          <Button
            compact
            onPress={() => {
              setItem(hideKey, "1");
              setHidden(true);
            }}
            testID="start-hide"
          >
            {t("home.hideCard")}
          </Button>
        )}
      />
      <Card.Content style={styles.body}>
        <ProgressBar progress={done / steps.length} style={styles.bar} />
        {steps.map((s, i) => (
          <Pressable
            key={s.key}
            onPress={() => !s.done && router.push(s.go)}
            disabled={s.done}
            accessibilityRole="button"
            accessibilityState={{ checked: s.done, disabled: s.done }}
            style={({ pressed }) => [styles.step, { backgroundColor: pressed ? theme.colors.secondaryContainer : "transparent" }]}
            testID={`start-${s.key}`}
          >
            <View style={[styles.num, { backgroundColor: s.done ? theme.colors.primary : theme.colors.surfaceVariant }]}>
              {s.done ? (
                <Pop on={s.done}>
                  <Icon source="check" size={16} color={theme.colors.onPrimary} />
                </Pop>
              ) : (
                <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
                  {String(i + 1)}
                </Text>
              )}
            </View>
            <Text
              variant="bodyLarge"
              style={[styles.flex, { color: s.done ? theme.colors.onSurfaceVariant : theme.colors.onSurface, textDecorationLine: s.done ? "line-through" : "none" }]}
            >
              {s.label}
            </Text>
            {!s.done && <Icon source="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />}
          </Pressable>
        ))}
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADIUS.lg },
  body: { gap: 2 },
  bar: { height: 6, borderRadius: 3, marginBottom: 8 },
  step: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, borderRadius: RADIUS.sm, paddingHorizontal: 4 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  cheer: { alignItems: "center", gap: 8, paddingVertical: 8 },
  center: { textAlign: "center" },
});
