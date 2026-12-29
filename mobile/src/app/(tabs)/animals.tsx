import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Button, Chip, FAB, Icon, Searchbar, SegmentedButtons, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FlocksScreen } from "@/components/flocks-view";
import { EmptyState } from "@/components/empty-state";
import { FadeIn, SkeletonList } from "@/components/motion";
import { OfflineNote } from "@/components/offline-note";
import { ANIMAL_FILTERS, maleCategories, matchesFilter, type AnimalFilter } from "@/lib/animal-filters";
import { useCached } from "@/lib/cache";
import { isStaff, useAnimals, useOptions, type Animal, useDryEvents } from "@/lib/data";
import { dryCowIds } from "@/lib/breeding";
import { farmToday } from "@/lib/dates";
import { fetchPregnancy } from "@/lib/herd-data";
import { useDescribe } from "@/lib/describe";
import { milkingCategories, optionLabel } from "@/lib/options";
import { photoUrl } from "@/lib/photos";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { RADIUS, semantic } from "@/lib/theme";

const isGoat = (a: Pick<Animal, "species">) => a.species === "goat" || a.species === "sheep";

/** Every animal on the farm, searchable; tap one for its page. */
export default function AnimalsTab() {
  const farm = useSession().current?.farm;
  if (farm && !farm.has_dairy && !farm.has_fattening && !farm.has_goat) return <FlocksScreen asTab />;
  return <Animals />;
}

function Animals() {
  const { t, locale } = usePrefs();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { current } = useSession();
  const farm = current?.farm;
  const role = current?.role;
  const options = useOptions();
  const { data, offline, loading, reload } = useAnimals(farm?.id);
  const [q, setQ] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);
  const hasCattle = Boolean(farm?.has_dairy || farm?.has_fattening);
  const hasGoats = Boolean(farm?.has_goat);
  const [group, setGroup] = useState<"cattle" | "goats">(hasCattle || !hasGoats ? "cattle" : "goats");
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<AnimalFilter>("any");
  const today = farmToday();
  const breeds = Boolean(farm?.has_dairy || farm?.has_goat);
  // Who is pregnant: the same list as the pregnancy tracker (loaded only when that filter is on).
  const preg = useCached(filter === "pregnant" && farm ? `pregnancy.${farm.id}.${today}` : null, () => fetchPregnancy(farm!.id, today));
  const filters = ANIMAL_FILTERS.filter((f) => (f === "milking" ? Boolean(farm?.has_dairy) : f === "pregnant" ? breeds : true));
  const { data: dryEvents, reload: reloadDry } = useDryEvents(farm?.has_dairy ? farm.id : undefined);
  // Up to date after a sale or a birth recorded elsewhere in the app.
  useFocusEffect(
    useCallback(() => {
      reload();
      reloadDry();
    }, [reload, reloadDry]),
  );

  const dry = useMemo(() => dryCowIds(dryEvents ?? [], today), [dryEvents, today]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const ctx = { milking: milkingCategories(options), males: maleCategories(options), pregnant: new Set((preg.data?.board ?? []).map((c) => c.id)), dry, today };
    return (data ?? []).filter(
      (a) =>
        (!onlyActive || a.status === "active") &&
        (!(hasCattle && hasGoats) || (group === "goats") === isGoat(a)) &&
        matchesFilter(a, filter, ctx) &&
        (!needle || a.tag_number.toLowerCase().includes(needle) || (a.name ?? "").toLowerCase().includes(needle)),
    );
  }, [data, q, onlyActive, group, hasCattle, hasGoats, filter, options, preg.data, dry, today]);

  const describe = useDescribe(options);
  const milking = useMemo(() => milkingCategories(options), [options]);
  const pregnantIds = useMemo(() => new Set((preg.data?.board ?? []).map((c) => c.id)), [preg.data]);

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="animals">
      <FlatList
        data={list}
        keyExtractor={(a) => a.id}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[theme.colors.primary]} />}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Text variant="headlineSmall" accessibilityRole="header">
                {t("animals.title")}
              </Text>
              <Button mode="contained-tonal" icon="qrcode-scan" onPress={() => router.push("/scan")} testID="open-scan">
                {t("scan.button")}
              </Button>
            </View>
            <Searchbar placeholder={t("animals.search")} value={q} onChangeText={setQ} mode="bar" testID="animal-search" />
            {hasCattle && hasGoats && (
              <SegmentedButtons
                value={group}
                onValueChange={(v) => setGroup(v as "cattle" | "goats")}
                buttons={[
                  { value: "cattle", label: t("animals.cattle"), icon: "cow", testID: "group-cattle" },
                  { value: "goats", label: t("animals.goats"), icon: "sheep", testID: "group-goats" },
                ]}
              />
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} keyboardShouldPersistTaps="handled">
              {filters.map((f) => (
                <Chip
                  key={f}
                  selected={filter === f}
                  showSelectedCheck
                  onPress={() => setFilter(f)}
                  style={styles.chip}
                  testID={`filter-${f}`}
                >
                  {t(`animals.f.${f}`)}
                </Chip>
              ))}
            </ScrollView>
            <View style={styles.row}>
              <Chip selected={onlyActive} showSelectedCheck onPress={() => setOnlyActive(true)} style={styles.chip}>
                {t("animals.active")}
              </Chip>
              <Chip selected={!onlyActive} showSelectedCheck onPress={() => setOnlyActive(false)} style={styles.chip} testID="animals-all">
                {t("animals.all")}
              </Chip>
              <Text variant="labelLarge" style={[styles.count, { color: theme.colors.onSurfaceVariant }]} testID="animal-count">
                {list.length === 1 ? t("animals.count_one") : t("animals.count", { n: list.length })}
              </Text>
            </View>
            {(farm?.has_layer || farm?.has_broiler || farm?.has_fattening) && (
              <View style={styles.links}>
                {(farm?.has_layer || farm?.has_broiler) && (
                  <Button mode="outlined" icon="egg-outline" onPress={() => router.push("/flocks")} style={styles.flex} contentStyle={styles.tall} testID="open-flocks">
                    {t("flock.title")}
                  </Button>
                )}
                {farm?.has_fattening && (
                  <Button mode="outlined" icon="weight-kilogram" onPress={() => router.push("/fattening")} style={styles.flex} contentStyle={styles.tall} testID="open-fattening">
                    {t("fatten.title")}
                  </Button>
                )}
              </View>
            )}
            {offline && <OfflineNote />}
          </View>
        }
        ListEmptyComponent={
          loading || (filter === "pregnant" && preg.loading && !preg.data) ? (
            <SkeletonList rows={5} testID="animals-loading" />
          ) : (
            <EmptyState
              icon={q || (filter !== "any" && (data ?? []).length > 0) ? "magnify-close" : group === "goats" ? "sheep" : "cow"}
              title={q ? t("animals.noMatch", { q }) : filter !== "any" && (data ?? []).length > 0 ? t("animals.noMatch", { q: t(`animals.f.${filter}`) }) : t("animals.empty")}
              body={!q && filter === "any" ? t("animals.emptyBody") : undefined}
              action={
                filter !== "any" && (data ?? []).length > 0 ? (
                  <Button mode="contained-tonal" onPress={() => setFilter("any")} testID="filter-clear">
                    {t("animals.f.any")}
                  </Button>
                ) : undefined
              }
              testID="animals-empty"
            />
          )
        }
        renderItem={({ item: a, index }) => {
          const badges: Badge[] = [];
          if (a.status !== "active") badges.push({ label: optionLabel(options, "cattle_status", a.status, locale), tone: "muted" });
          if (a.is_fattening) badges.push({ label: t("animals.fattening"), icon: "weight-kilogram", tone: "info" });
          if (a.status === "active" && milking.includes(a.category) && !dry.has(a.id)) badges.push({ label: t("animals.f.milking"), icon: "water", tone: "good" });
          if (pregnantIds.has(a.id)) badges.push({ label: t("animals.f.pregnant"), icon: "heart", tone: "warn" });
          return (
            <FadeIn index={index}>
              <AnimalRow animal={a} detail={describe(a)} badges={badges} />
            </FadeIn>
          );
        }}
      />
      {isStaff(role) && (
        <FAB
          icon="plus"
          label={t("animal.addShort")}
          style={styles.fab}
          onPress={() => router.push({ pathname: "/record/animal", params: { group: hasCattle && hasGoats ? group : hasGoats ? "goats" : "cattle" } })}
          testID="add-animal"
        />
      )}
    </View>
  );
}

type Badge = { label: string; icon?: string; tone: "good" | "warn" | "info" | "muted" };

/** One animal: its picture (or a species icon), the tag big, a short line, and coloured badges. */
function AnimalRow({ animal: a, detail, badges }: { animal: Animal; detail: string; badges: Badge[] }) {
  const theme = useTheme();
  const tone = semantic(theme);
  const colours = {
    good: [tone.goodBg, tone.good],
    warn: [tone.warnBg, tone.warn],
    info: [tone.infoBg, tone.info],
    muted: [theme.colors.surfaceVariant, theme.colors.onSurfaceVariant],
  } as const;
  const uri = a.photo_path ? photoUrl("animal-photos", a.photo_path) : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: "/animal/[id]", params: { id: a.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.item, { backgroundColor: pressed ? theme.colors.elevation.level3 : theme.colors.elevation.level1 }]}
      testID={`animal-${a.tag_number}`}
    >
      {uri ? (
        <Image source={{ uri }} style={styles.pic} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.pic, styles.picIcon, { backgroundColor: theme.colors.primaryContainer }]}>
          <Icon source={isGoat(a) ? "sheep" : "cow"} size={30} color={theme.colors.onPrimaryContainer} />
        </View>
      )}
      <View style={styles.body}>
        <Text variant="titleMedium" numberOfLines={1}>
          <Text variant="titleMedium" style={styles.tag}>{`#${a.tag_number}`}</Text>
          {a.name ? <Text variant="titleMedium" style={{ color: theme.colors.onSurfaceVariant }}>{`  ${a.name}`}</Text> : null}
        </Text>
        <Text variant="bodySmall" numberOfLines={1} style={{ color: theme.colors.onSurfaceVariant }}>
          {detail}
        </Text>
        {badges.length > 0 && (
          <View style={styles.badges}>
            {badges.map((b) => (
              <View key={b.label} style={[styles.badge, { backgroundColor: colours[b.tone][0] }]}>
                {b.icon ? <Icon source={b.icon} size={12} color={colours[b.tone][1]} /> : null}
                <Text variant="labelSmall" style={{ color: colours[b.tone][1] }}>
                  {b.label}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
      <Icon source="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 96, gap: 8, width: "100%", maxWidth: 720, alignSelf: "center" },
  header: { gap: 12, marginBottom: 4, paddingHorizontal: 4 },
  links: { flexDirection: "row", gap: 8 },
  tall: { height: 44 },
  filters: { gap: 8, paddingRight: 8 },
  chip: { minHeight: 36, justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { marginLeft: "auto" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: RADIUS.md, padding: 12, minHeight: 76 },
  pic: { width: 56, height: 56, borderRadius: RADIUS.sm },
  picIcon: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, gap: 2 },
  tag: { fontVariant: ["tabular-nums"] },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11 },
  fab: { position: "absolute", right: 16, bottom: 16 },
});
