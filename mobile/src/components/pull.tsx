import { useState } from "react";
import { RefreshControl } from "react-native";
import { useTheme } from "react-native-paper";

/** Pull down to load again: a ready RefreshControl for a ScrollView or FlatList. */
export function usePull(load: () => unknown) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const onRefresh = async () => {
    setBusy(true);
    try {
      await load();
    } catch {
      // The screen shows its own error or offline note.
    } finally {
      setBusy(false);
    }
  };
  return <RefreshControl refreshing={busy} onRefresh={onRefresh} colors={[theme.colors.primary]} tintColor={theme.colors.primary} />;
}
