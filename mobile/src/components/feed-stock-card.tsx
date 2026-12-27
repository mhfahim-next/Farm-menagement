import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, Card, Checkbox, Text, TextInput, useTheme } from "react-native-paper";
import { ChoiceChips } from "@/components/fields";
import { FormError } from "@/components/form-error";
import { useCached } from "@/lib/cache";
import { isStaff } from "@/lib/data";
import { parseNumber } from "@/lib/entries";
import { FEED_PARTS, kgPerUnit, type FeedLink, type FeedPart } from "@/lib/feed-stock";
import { usePrefs } from "@/lib/prefs";
import { fetchFeedStock, saveFeedStock, takeFeed, type FeedStock } from "@/lib/suppliers";
import { inputRadius } from "@/lib/theme";
import { useToast } from "@/lib/toast";

type Totals = { concentrateKg: number; strawKg: number; greenKg: number };

/** The day's feed off the stock: with a button, or by itself once the owner has allowed it. Needs the internet. */
export function FeedStockCard({ farmId, day, totals, role }: { farmId: string; day: string; totals: Totals; role: string | undefined }) {
  const { t, n, date } = usePrefs();
  const theme = useTheme();
  const toast = useToast();
  const { data, offline, reload } = useCached(`feedstock.${farmId}.${day}.${totals.concentrateKg}.${totals.greenKg}.${totals.strawKg}`, () => fetchFeedStock(farmId, day, totals));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const owner = role === "owner";
  const muted = { color: theme.colors.onSurfaceVariant };

  const take = async () => {
    setBusy(true);
    try {
      const r = await takeFeed(farmId, day, data.uses);
      toast(t(r === "done" ? "feedStock.taken" : r === "already" ? "feedStock.already" : "feedStock.nothing"));
      await reload();
    } catch (e) {
      toast(`${t("common.error")} ${e instanceof Error ? e.message : ""}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card mode="contained" style={{ marginTop: 16, borderRadius: 12, backgroundColor: theme.colors.elevation.level1 }} testID="feed-stock">
      <Card.Title title={t("feedStock.title")} titleVariant="titleSmall" />
      <Card.Content style={{ gap: 10 }}>
        {data.items.length === 0 ? (
          <>
            <Text style={muted}>{t("feedStock.noItems")}</Text>
            {isStaff(role) && (
              <Button mode="outlined" icon="plus" onPress={() => router.push("/record/stock-item")}>
                {t("stock.newItem")}
              </Button>
            )}
          </>
        ) : (
          <>
            <Text variant="bodySmall" style={data.auto ? { color: theme.colors.primary } : muted} testID="feed-auto">
              {data.auto ? t("feedStock.autoOn", { date: date(data.approvedAt?.slice(0, 10)) }) : t("feedStock.autoOff")}
            </Text>
            {data.uses.map((u) => {
              const unit = t(`unit.${u.item.unit}`);
              return (
                <View key={u.item.id}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <Text style={{ flex: 1 }}>{`${u.item.name} · ${t(`feed.${u.part}`)} ${n(u.share)}%`}</Text>
                    <Text style={{ fontWeight: "700" }}>{`${n(u.need, 2)} ${unit}`}</Text>
                  </View>
                  {!data.takenToday && u.take < u.need && (
                    <Text variant="bodySmall" style={{ color: theme.colors.error }}>
                      {t("feedStock.short", { n: `${n(u.take, 2)} ${unit}` })}
                    </Text>
                  )}
                </View>
              );
            })}
            {data.takenToday ? (
              <Text style={{ color: theme.colors.primary }}>{`✓ ${t("feedStock.doneToday")}`}</Text>
            ) : data.uses.length > 0 ? (
              isStaff(role) && (
                <Button mode="contained" icon="minus-circle-outline" onPress={take} loading={busy} disabled={busy || offline} testID="feed-take">
                  {t("feedStock.take")}
                </Button>
              )
            ) : (
              !owner && <Text style={muted}>{t("feedStock.notSet")}</Text>
            )}
            {offline && (
              <Text variant="bodySmall" style={muted}>
                {t("common.offline")}
              </Text>
            )}
            {!owner && (
              <Text variant="bodySmall" style={muted}>
                {t("feedStock.onlyOwner")}
              </Text>
            )}
            {owner && !editing && (
              <Button mode="text" icon="cog-outline" onPress={() => setEditing(true)} disabled={offline} testID="feed-setup">
                {t("feedStock.setup")}
              </Button>
            )}
            {owner && editing && (
              <Setup
                farmId={farmId}
                data={data}
                onDone={async () => {
                  setEditing(false);
                  await reload();
                }}
              />
            )}
          </>
        )}
      </Card.Content>
    </Card>
  );
}

/** Owner only: which items are which part of the feed, and the permission to take it by itself. */
function Setup({ farmId, data, onDone }: { farmId: string; data: FeedStock; onDone: () => Promise<void> }) {
  const { t } = usePrefs();
  const theme = useTheme();
  const toast = useToast();
  const [part, setPart] = useState<Record<string, string>>(() => Object.fromEntries(data.links.map((l) => [l.item_id, l.part])));
  const [share, setShare] = useState<Record<string, string>>(() => Object.fromEntries(data.links.map((l) => [l.item_id, String(l.share)])));
  const [auto, setAuto] = useState(data.auto);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  const save = async () => {
    const links: FeedLink[] = [];
    const sum = new Map<FeedPart, number>();
    for (const i of data.items) {
      const p = part[i.id] as FeedPart | "" | undefined;
      if (!p || !kgPerUnit(i)) continue;
      const s = parseNumber(share[i.id]) ?? 100;
      if (!Number.isFinite(s) || s <= 0 || s > 100) return setError(t("feedStock.errShare"));
      sum.set(p, (sum.get(p) ?? 0) + s);
      links.push({ item_id: i.id, part: p, share: s });
    }
    for (const [p, total] of sum) if (total > 100.001) return setError(t("feedStock.errOver", { part: t(`feed.${p}`) }));
    if (auto && !links.length) return setError(t("feedStock.errNone"));
    setError(null);
    setDetail(null);
    setBusy(true);
    try {
      await saveFeedStock(farmId, links, auto);
      toast(t(auto ? "feedStock.savedAuto" : "feedStock.saved"));
      await onDone();
    } catch (e) {
      setError(t("common.error"));
      setDetail(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }} testID="feed-setup-form">
      <Text variant="titleSmall">{t("feedStock.setup")}</Text>
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        {t("feedStock.setupHint")}
      </Text>
      {data.items.map((i) => (
        <View key={i.id} style={{ gap: 6 }}>
          <Text variant="labelLarge">{i.name}</Text>
          {kgPerUnit(i) === null ? (
            <Text variant="bodySmall" style={{ color: theme.colors.error }}>
              {t("feedStock.needsKg")}
            </Text>
          ) : (
            <>
              <ChoiceChips options={[{ value: "", label: t("feedStock.notUsed") }, ...FEED_PARTS.map((p) => ({ value: p, label: t(`feed.${p}`) }))]} value={part[i.id] ?? ""} onChange={(v) => setPart({ ...part, [i.id]: v })} testID={`part-${i.name}`} />
              {part[i.id] ? (
                <TextInput outlineStyle={inputRadius} mode="outlined" dense label={t("feedStock.share")} placeholder="100" value={share[i.id] ?? ""} onChangeText={(v) => setShare({ ...share, [i.id]: v })} keyboardType="decimal-pad" testID={`share-${i.name}`} />
              ) : null}
            </>
          )}
        </View>
      ))}
      <View style={{ borderRadius: 12, backgroundColor: theme.colors.tertiaryContainer }}>
        <Checkbox.Item label={t("feedStock.allow")} status={auto ? "checked" : "unchecked"} onPress={() => setAuto(!auto)} position="leading" labelStyle={{ textAlign: "left" }} testID="feed-allow" />
        <Text variant="bodySmall" style={{ paddingHorizontal: 16, paddingBottom: 10, color: theme.colors.onTertiaryContainer }}>
          {t("feedStock.allowHint")}
        </Text>
      </View>
      <FormError message={error} detail={detail} />
      <Button mode="contained" onPress={save} loading={busy} disabled={busy} testID="feed-setup-save">
        {t("feedStock.save")}
      </Button>
    </View>
  );
}
