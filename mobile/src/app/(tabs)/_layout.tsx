import { Tabs } from "expo-router";
import { StyleSheet, View } from "react-native";
import { BottomNavigation, Icon, useTheme } from "react-native-paper";
import { useAnimals, useFlocks, useOptions } from "@/lib/data";
import { useOfflineDownload } from "@/lib/offline";
import { useOutbox } from "@/lib/outbox";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { useNotifySchedule } from "@/lib/use-notify";

const ICONS: Record<string, [string, string]> = {
  home: ["home-variant", "home-variant-outline"],
  animals: ["cow", "cow"],
  birds: ["egg", "egg-outline"],
  entry: ["plus", "plus"],
  sales: ["wallet", "wallet-outline"],
  more: ["dots-horizontal-circle", "dots-horizontal-circle-outline"],
};

/** Material 3 bottom navigation; tabs the farm has no use for are left out. */
export default function TabsLayout() {
  const { t, locale } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const { waiting } = useOutbox();
  const farm = current?.farm;
  // Load the lists once at start, so entries work later even without internet.
  useOptions();
  useAnimals(farm?.has_dairy || farm?.has_fattening || farm?.has_goat ? farm.id : undefined);
  useFlocks(farm?.has_layer || farm?.has_broiler ? farm.id : undefined);
  useNotifySchedule();
  // The current farm's data is kept on the phone, so the app works without internet.
  useOfflineDownload(current, locale);
  const hidden = new Set<string>();
  const birdsOnly = Boolean(farm && !farm.has_dairy && !farm.has_fattening && !farm.has_goat);
  // Doctors write only vaccines and breeding (sent for approval): no sales.
  if (current?.role === "vet") hidden.add("sales");
  // View-only members: no entry tab.
  if (current?.role === "viewer") hidden.add("entry");
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={({ state, descriptors, navigateToTab, insets }) => {
        const routes = state.routes.filter((r) => !hidden.has(r.name));
        const active = state.routes[state.index]?.key;
        return (
          <BottomNavigation.Bar
            navigationState={{
              index: Math.max(
                0,
                routes.findIndex((r) => r.key === active),
              ),
              routes: routes.map((r) => ({ key: r.key, name: r.name })),
            }}
            safeAreaInsets={insets}
            onTabPress={({ route }) => navigateToTab(route.key)}
            renderIcon={({ route, focused, color }) => {
              const routeName = (route as { name: string }).name;
              const name = routeName === "animals" && birdsOnly ? "birds" : routeName;
              // Entry is the most used tab: always a filled green button, so the thumb finds it.
              if (name === "entry")
                return (
                  <View style={[styles.entry, { backgroundColor: theme.colors.primary, opacity: focused ? 1 : 0.92 }]}>
                    <Icon source="plus" size={26} color={theme.colors.onPrimary} />
                  </View>
                );
              return <Icon source={(ICONS[name] ?? ["circle", "circle-outline"])[focused ? 0 : 1]} size={24} color={color} />;
            }}
            getLabelText={({ route }) => {
              const d = descriptors[route.key];
              return (d?.options.title as string | undefined) ?? (route as { name: string }).name;
            }}
            getBadge={({ route }) => ((route as { name: string }).name === "entry" && waiting > 0 ? waiting : false)}
            getTestID={({ route }) => `tab-${(route as { name: string }).name}`}
          />
        );
      }}
    >
      <Tabs.Screen name="home" options={{ title: t("tabs.home") }} />
      <Tabs.Screen name="animals" options={{ title: birdsOnly ? t("flock.tab") : t("tabs.animals") }} />
      <Tabs.Screen name="entry" options={{ title: t("tabs.entry") }} />
      <Tabs.Screen name="sales" options={{ title: t("tabs.sales") }} />
      <Tabs.Screen name="more" options={{ title: t("tabs.more") }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  entry: { width: 56, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
