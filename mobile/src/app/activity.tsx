import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Icon, List, Text, useTheme } from "react-native-paper";
import { ChoiceChips } from "@/components/fields";
import { FormError } from "@/components/form-error";
import { activityCattleId, activityChangedFields, activityDay, activityDetails, activityRoute, activityTime, type ActivityRow } from "@/lib/activity-core";
import { useOptions } from "@/lib/data";
import type { MessageKey } from "@/lib/i18n/en";
import { usePrefs } from "@/lib/prefs";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";

const PAGE = 50;
/** The kinds of records people look for most; "" is everything. */
const KINDS = ["", "cattle", "milk_records", "health_records", "breeding_events", "transactions", "sales", "farm_members"] as const;
const ICON: Record<ActivityRow["action"], string> = { insert: "plus-circle-outline", update: "pencil-outline", delete: "delete-outline" };

type Loaded = { rows: ActivityRow[]; names: Record<string, string>; tags: Record<string, string>; more: boolean };

async function load(farmId: string, kind: string, before: number | null, prev: Loaded | null): Promise<Loaded> {
  let q = supabase
    .from("farm_activity")
    .select("id, user_id, entity, action, record_id, row_count, info, changed, created_at")
    .eq("farm_id", farmId)
    .order("id", { ascending: false })
    .limit(PAGE + 1);
  if (kind) q = q.eq("entity", kind);
  if (before) q = q.lt("id", before);
  const { data, error } = await q;
  if (error) throw error;
  const got = (data ?? []) as ActivityRow[];
  const rows = got.slice(0, PAGE);
  const names = { ...(prev?.names ?? {}) };
  const tags = { ...(prev?.tags ?? {}) };
  const people = [...new Set(rows.flatMap((r) => (r.user_id && !(r.user_id in names) ? [r.user_id] : [])))];
  const animals = [...new Set(rows.flatMap((r) => {
    const id = r.entity !== "cattle" ? activityCattleId(r) : null;
    return id && !(id in tags) ? [id] : [];
  }))];
  const [p, c] = await Promise.all([
    people.length ? supabase.from("profiles").select("id, full_name").in("id", people) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    animals.length ? supabase.from("cattle").select("id, tag_number, name").eq("farm_id", farmId).in("id", animals) : Promise.resolve({ data: [] as { id: string; tag_number: string; name: string | null }[] }),
  ]);
  for (const x of p.data ?? []) names[x.id] = x.full_name ?? "";
  for (const x of c.data ?? []) tags[x.id] = `${x.tag_number}${x.name ? ` · ${x.name}` : ""}`;
  return { rows: [...(prev?.rows ?? []), ...rows], names, tags, more: got.length > PAGE };
}

/** Who added, changed or deleted what (owners and managers). */
export default function Activity() {
  const { t, locale, n, money, date } = usePrefs();
  const theme = useTheme();
  const { current } = useSession();
  const farm = current?.farm;
  const options = useOptions();
  const [kind, setKind] = useState("");
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notReady, setNotReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchPage = useCallback(
    async (k: string, prev: Loaded | null) => {
      if (!farm) return;
      setBusy(true);
      try {
        const before = prev?.rows.length ? prev.rows[prev.rows.length - 1].id : null;
        setData(await load(farm.id, k, before, prev));
        setError(null);
        setNotReady(false);
      } catch (e) {
        const code = (e as { code?: string }).code;
        // The table isn't there until the website's migration has run.
        if (code === "42P01" || code === "PGRST205") setNotReady(true);
        else setError(e instanceof Error ? e.message : (e as { message?: string }).message ?? String(e));
      } finally {
        setBusy(false);
      }
    },
    [farm],
  );

  useFocusEffect(
    useCallback(() => {
      fetchPage(kind, null);
    }, [fetchPage, kind]),
  );

  const label = (key: string) => t(key as MessageKey);
  const enumLabel = (v: string) => {
    const r = options?.find((o) => o.value === v);
    if (r) return locale === "bn" ? r.label_bn || r.label_en : r.label_en;
    return v.replace(/_/g, " ");
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace("/more"));
  const isManager = current?.role === "owner" || current?.role === "manager";

  // Group by the Bangladesh calendar day.
  const days: { day: string; rows: ActivityRow[] }[] = [];
  for (const r of data?.rows ?? []) {
    const day = activityDay(r.created_at);
    const last = days[days.length - 1];
    if (last?.day === day) last.rows.push(r);
    else days.push({ day, rows: [r] });
  }

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="activity">
      <Appbar.Header mode="small" elevated={false}>
        <Appbar.BackAction onPress={back} accessibilityLabel={t("animal.back")} />
        <Appbar.Content title={t("act.title")} />
      </Appbar.Header>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await fetchPage(kind, null);
              setRefreshing(false);
            }}
            colors={[theme.colors.primary]}
          />
        }
      >
        <View style={styles.inner}>
          {!isManager ? null : notReady ? (
            <Text style={[styles.note, { color: theme.colors.onSurfaceVariant }]}>{t("act.notReady")}</Text>
          ) : (
            <>
              <ChoiceChips
                options={KINDS.map((k) => ({ value: k, label: k ? label(`act.entity.${k}`) : t("act.all") }))}
                value={kind}
                onChange={(k) => {
                  setKind(k);
                  setData(null);
                }}
                testID="act-kind"
              />
              {error && <FormError message={t("common.error")} detail={error} />}
              {data && data.rows.length === 0 && (
                <View style={styles.empty}>
                  <Icon source="history" size={48} color={theme.colors.onSurfaceVariant} />
                  <Text style={{ color: theme.colors.onSurfaceVariant, textAlign: "center" }}>{kind ? t("act.emptyFiltered") : t("act.empty")}</Text>
                </View>
              )}
              {days.map((d) => (
                <View key={d.day} style={styles.section}>
                  <Text variant="titleSmall" style={[styles.heading, { color: theme.colors.onSurfaceVariant, borderBottomColor: theme.colors.outlineVariant }]} accessibilityRole="header">
                    {date(d.day)}
                  </Text>
                  {d.rows.map((r) => {
                    const who = r.user_id ? data?.names[r.user_id] || t("act.someone") : t("act.system");
                    const cattle = r.entity !== "cattle" ? activityCattleId(r) : null;
                    const tag = cattle ? data?.tags[cattle] : null;
                    const details = activityDetails(r.info ?? {}).map((x) =>
                      x.kind === "enum" ? enumLabel(x.value) : x.kind === "litres" ? `${n(x.value, 2)} L` : x.kind === "money" ? money(x.value, farm?.currency ?? "BDT") : x.kind === "date" ? date(x.value) : x.value,
                    );
                    const fields = r.action === "update" ? activityChangedFields(r.changed) : [];
                    const lines = [
                      [activityTime(r.created_at), tag, ...details].filter(Boolean).join(" · ") + (r.row_count > 1 ? " …" : ""),
                      fields.length ? t("act.changed", { fields: [...new Set(fields.map((k) => { const v = label(`act.field.${k}`); return v === `act.field.${k}` ? k.replace(/_/g, " ") : v; }))].join(", ") }) : "",
                    ].filter(Boolean);
                    const route = activityRoute(r);
                    return (
                      <List.Item
                        key={r.id}
                        title={`${who} ${t(`act.action.${r.action}`)} · ${label(`act.entity.${r.entity}`)}${r.row_count > 1 ? ` · ${t("act.rows", { n: n(r.row_count) })}` : ""}`}
                        titleNumberOfLines={2}
                        description={lines.join("\n")}
                        descriptionNumberOfLines={4}
                        left={(p) => <List.Icon {...p} icon={ICON[r.action]} color={r.action === "delete" ? theme.colors.error : p.color} />}
                        right={route ? (p) => <List.Icon {...p} icon="chevron-right" /> : undefined}
                        onPress={route ? () => router.push(route as Href) : undefined}
                        testID={`act-${r.id}`}
                      />
                    );
                  })}
                </View>
              ))}
              {data?.more && (
                <Button mode="text" onPress={() => fetchPage(kind, data)} loading={busy} disabled={busy} testID="act-more">
                  {t("act.more")}
                </Button>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 12, paddingBottom: 40 },
  inner: { width: "100%", maxWidth: 720, alignSelf: "center", gap: 8 },
  empty: { alignItems: "center", gap: 12, marginTop: 48, paddingHorizontal: 24 },
  note: { textAlign: "center", marginTop: 48, paddingHorizontal: 24 },
  section: { marginBottom: 8 },
  heading: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
});
