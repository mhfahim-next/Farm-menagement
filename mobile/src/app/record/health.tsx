import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Button, HelperText, TextInput } from "react-native-paper";
import { AnimalPicker, ChoiceChips, DateField, Label, NumberField } from "@/components/fields";
import { FormError } from "@/components/form-error";
import { FormScreen } from "@/components/form-screen";
import { PickOne } from "@/components/pick-one";
import { isStaff, useAnimals, useOptions, useStock } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { useDescribe } from "@/lib/describe";
import { parseNumber } from "@/lib/entries";
import { optionLabel, optionsOf } from "@/lib/options";
import { cacheKeys, readCache, readView } from "@/lib/cache";
import type { AnimalDetail } from "@/lib/data";
import { isOnline } from "@/lib/net";
import { useOutbox } from "@/lib/outbox";
import { diff } from "@/lib/outbox-core";
import { pendingEntries } from "@/lib/outbox-store";
import { usePrefs } from "@/lib/prefs";
import { addDays, healthEntry, healthFields, uuid } from "@/lib/records";
import { recentProducts } from "@/lib/recent-products";
import { submitForApproval } from "@/lib/site-api";
import { useSession } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/lib/toast";
import { inputRadius } from "@/lib/theme";

/** Presets meant for goats & sheep (the rest are for cattle). */
const SMALL_RUMINANT = ["ppr", "goat_pox", "et", "goat_deworm"];

/** A vaccine, dewormer, spray or treatment for one animal or many at once. */
export default function HealthRecord() {
  const { animal, id, type: kind } = useLocalSearchParams<{ animal?: string; id?: string; type?: string }>();
  const { t, n, locale, date: fmt } = usePrefs();
  const { current } = useSession();
  const farm = current?.farm;
  const vet = current?.role === "vet";
  const options = useOptions();
  const { data: animals } = useAnimals(farm?.id);
  const describe = useDescribe(options);
  const { save } = useOutbox();
  const toast = useToast();
  const active = useMemo(() => (animals ?? []).filter((a) => a.status === "active"), [animals]);

  const [ids, setIds] = useState<string[]>(animal ? [animal] : []);
  const [date, setDate] = useState(farmToday());
  const [type, setType] = useState(kind || "vaccination");
  const [product, setProduct] = useState("");
  const [interval, setInterval] = useState("");
  const [cost, setCost] = useState("");
  const [notes, setNotes] = useState("");
  const [stockId, setStockId] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Medicine and vaccines the farm keeps in stock (doctors have no access to it).
  const { data: stock } = useStock(isStaff(current?.role) ? farm?.id : undefined);
  const medicines = (stock ?? []).filter((i) => ["medicine", "vaccine", "supplement"].includes(i.kind) && (!i.archived || i.id === stockId));
  const fromStock = medicines.find((i) => i.id === stockId);

  // Editing one saved record: load it (from the animal's page kept on the phone when offline).
  const [was, setWas] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const fresh = isOnline()
        ? await supabase
            .from("health_records")
            .select("*")
            .eq("id", id)
            .maybeSingle()
            .then(
              (x) => (x.error ? undefined : x.data),
              () => undefined,
            )
        : undefined;
      const data = fresh === undefined && animal ? (readView<AnimalDetail>(`animal.${animal}`, pendingEntries())?.health.find((h) => h.id === id) ?? null) : fresh;
      if (cancelled || !data) return;
      const r = data as { cattle_id: string; record_date: string; record_type: string; product: string | null; interval_days: number | null; cost: number | null; description: string | null; stock_item_id?: string | null; stock_qty?: number | null };
      setWas(data as Record<string, unknown>);
      setIds([r.cattle_id]);
      setDate(r.record_date);
      setType(r.record_type);
      setProduct(r.product ?? "");
      setInterval(r.interval_days ? String(r.interval_days) : "");
      setCost(r.cost !== null ? String(Number(r.cost)) : "");
      setStockId(r.stock_item_id ?? "");
      setStockQty(r.stock_qty ? String(Number(r.stock_qty)) : "");
      setNotes(r.description && r.description !== r.product ? r.description : "");
    })();
    return () => {
      cancelled = true;
    };
  }, [id, animal]);

  // What this farm gave before (from the animal pages kept on the phone).
  const history = useMemo(() => {
    const mine = new Set((animals ?? []).map((a) => a.id));
    return cacheKeys("animal.")
      .filter((k) => mine.has(k.slice("animal.".length)))
      .flatMap((k) => readCache<AnimalDetail>(k)?.health ?? []);
  }, [animals]);
  const recent = useMemo(() => recentProducts(history, type), [history, type]);
  const types = optionsOf(options, "health_type");
  const presets = optionsOf(options, "health_preset")
    .filter((p) => (SMALL_RUMINANT.includes(p.value) ? farm?.has_goat : farm?.has_dairy || farm?.has_fattening))
    // Opened as "Dewormer", "Vaccine"…: quick picks of that kind only.
    .filter((p) => !kind || !(p.meta as { record_type?: string } | null)?.record_type || (p.meta as { record_type?: string }).record_type === kind);
  const days = parseNumber(interval);
  const next = days && Number.isInteger(days) && days > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) ? addDays(date, days) : null;

  const usePreset = (value: string) => {
    const p = presets.find((x) => x.value === value)?.meta as { product?: string; record_type?: string; interval_days?: number } | undefined;
    if (!p) return;
    if (p.record_type) setType(p.record_type);
    if (p.product) setProduct(p.product);
    setInterval(p.interval_days ? String(p.interval_days) : "");
  };

  const submit = async () => {
    if (!farm) return;
    const r = healthEntry({ cattleIds: ids, date, type, product, interval, cost, notes, stock: fromStock ? { itemId: stockId, qty: stockQty } : null }, farmToday(), types.map((x) => x.value));
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setDetail(null);
    setBusy(true);
    // A doctor's entry waits for the owner or a manager to approve it.
    if (vet) {
      try {
        await submitForApproval(farm.id, locale, id ? "update_health" : "record_health", healthFields(r.entry, id));
        toast(t("appr.sent"));
        return router.back();
      } catch (e) {
        setError(t("common.error"));
        setDetail(e instanceof Error ? e.message : String(e));
        return;
      } finally {
        setBusy(false);
      }
    }
    if (id) {
      const before = was ?? {};
      const patch = diff(
        {
          record_date: r.entry.record_date,
          record_type: r.entry.record_type,
          product: r.entry.product,
          medicine: r.entry.product,
          description: r.entry.notes ?? r.entry.product,
          interval_days: r.entry.interval_days,
          next_due_date: r.entry.next_due_date,
          cost: r.entry.cost,
          // Only when the record was read with its stock fields and this person sees the stock.
          ...("stock_item_id" in before && stock && { stock_item_id: r.entry.stock_item_id ?? null, stock_qty: r.entry.stock_qty ?? null }),
        },
        before,
      );
      const res = await save({
        kind: "update",
        farmId: farm.id,
        data: {
          table: "health_records",
          id,
          patch,
          seen: (before.updated_at as string | null | undefined) ?? undefined,
          before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? null])),
          label: `${optionLabel(options, "health_type", r.entry.record_type, locale)} · ${r.entry.product}`,
        },
      });
      setBusy(false);
      if (res.status === "error") {
        setError(t("common.error"));
        setDetail(res.error);
        return;
      }
      toast(res.status === "queued" ? t("entry.queued") : t("rec.saved"));
      return router.back();
    }
    const label = `${optionLabel(options, "health_type", r.entry.record_type, locale)} · ${r.entry.product} · ${t("rec.animalsN", { n: r.entry.cattle_ids.length })}`;
    const res = await save({ kind: "health", farmId: farm.id, data: { ...r.entry, ids: r.entry.cattle_ids.map(() => uuid()), label } });
    setBusy(false);
    if (res.status === "error") {
      setError(t("common.error"));
      setDetail(res.error);
      return;
    }
    toast(res.status === "saved" ? t("rec.healthSaved", { n: r.entry.cattle_ids.length }) : t("entry.queued"));
    router.back();
  };

  return (
    <FormScreen
      title={id ? t("rec.editTitle") : kind ? t("rec.addType", { type: optionLabel(options, "health_type", kind, locale) }) : t("rec.healthTitle")}
      testID="health-form"
      footer={
        <>
          <FormError message={error} detail={detail} />
          <Button mode="contained" icon="content-save-outline" onPress={submit} loading={busy} disabled={busy} contentStyle={{ height: 50 }} testID="health-save">
            {ids.length > 1 ? t("rec.saveForN", { n: ids.length }) : t("rec.save")}
          </Button>
        </>
      }
    >
      {presets.length > 0 && (
        <>
          <Label>{t("rec.presets")}</Label>
          <ChoiceChips options={presets.map((p) => ({ value: p.value, label: optionLabel(options, "health_preset", p.value, locale) }))} value={[]} onChange={usePreset} testID="preset" />
        </>
      )}
      <Label>{t("rec.what")}</Label>
      <ChoiceChips options={types.map((o) => ({ value: o.value, label: optionLabel(options, "health_type", o.value, locale) }))} value={type} onChange={setType} testID="htype" />
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("rec.product")} value={product} onChangeText={setProduct} testID="health-product" />
      {recent.length > 0 && (
        <>
          <Label>{t("rec.recentProducts")}</Label>
          <ChoiceChips options={recent.map((p) => ({ value: p, label: p, icon: "history" }))} value={product} onChange={setProduct} testID="recent-product" />
        </>
      )}
      {medicines.length > 0 && (!id || (was && "stock_item_id" in was)) && (
        <>
          <PickOne
            label={t("health.fromStock")}
            options={[{ value: "", label: t("health.notFromStock") }, ...medicines.map((i) => ({ value: i.id, label: i.name }))]}
            value={stockId}
            onChange={(v) => {
              setStockId(v);
              const i = medicines.find((x) => x.id === v);
              if (i && !product.trim()) setProduct(i.name);
            }}
            testID="health-stock"
          />
          {fromStock && (
            <>
              <NumberField label={t(id ? "health.stockQty" : "health.stockQtyEach", { unit: t(`unit.${fromStock.unit}` as "unit.kg") })} value={stockQty} onChange={setStockQty} testID="health-stock-qty" />
              <HelperText type="info" visible>
                {`${t("stock.onHandNow", { n: n(Number(fromStock.on_hand), 2), unit: t(`unit.${fromStock.unit}` as "unit.kg") })}. ${t("health.stockCostHint")}`}
              </HelperText>
            </>
          )}
        </>
      )}
      <NumberField label={t("rec.interval")} value={interval} onChange={setInterval} affix={t("rec.daysShort")} testID="health-interval" />
      <HelperText type="info" visible>
        {next ? t("rec.nextDue", { date: fmt(next) }) : t("rec.intervalHint")}
      </HelperText>
      <DateField value={date} onChange={setDate} />
      {!id && (
        <>
          <Label>{t("rec.animals")}</Label>
          <AnimalPicker animals={active} selected={ids} onChange={setIds} multi describe={describe} />
        </>
      )}
      <NumberField label={t("rec.cost")} value={cost} onChange={setCost} icon="cash" testID="health-cost" />
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("rec.notes")} value={notes} onChangeText={setNotes} multiline testID="health-notes" />
    </FormScreen>
  );
}
