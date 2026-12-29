import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Button, SegmentedButtons, Text, TextInput } from "react-native-paper";
import { ChoiceChips, DateField, Label, NumberField } from "@/components/fields";
import { FormError } from "@/components/form-error";
import { FormScreen } from "@/components/form-screen";
import { PickOne } from "@/components/pick-one";
import { useFlocks, useStock } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { isOnline } from "@/lib/net";
import { useOutbox } from "@/lib/outbox";
import { diff, type Row } from "@/lib/outbox-core";
import { usePrefs } from "@/lib/prefs";
import { STOCK_SECTIONS, stockMoveEntry, uuid } from "@/lib/records";
import { useSession } from "@/lib/session";
import { loadMove, useSuppliers, type EditableMove } from "@/lib/suppliers";
import { inputRadius } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { purchaseOwed } from "@/lib/trade";

/** Used some, counted what is left, or gave goods back to a supplier. With `id` it corrects a use or a return. */
export default function StockMoveForm() {
  const params = useLocalSearchParams<{ item?: string; type?: string; supplier?: string; id?: string }>();
  const { t, n, money } = usePrefs();
  const farm = useSession().current?.farm;
  const currency = farm?.currency ?? "BDT";
  const { data } = useStock(farm?.id);
  const { data: flocks } = useFlocks(farm?.id);
  const { data: allSuppliers } = useSuppliers(farm?.id);
  const [itemId, setItemId] = useState(params.item ?? "");
  const item = (data ?? []).find((i) => i.id === itemId);
  const toast = useToast();
  const { save } = useOutbox();
  const [was, setWas] = useState<EditableMove | null>(null);
  const [type, setType] = useState(params.type === "adjust" || params.type === "return" ? params.type : "use");
  const [date, setDate] = useState(farmToday());
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState("");
  const [refund, setRefund] = useState<"credit" | "cash">("credit");
  const [supplierId, setSupplierId] = useState(params.supplier ?? "");
  const [counted, setCounted] = useState("");
  const [module, setModule] = useState(item?.module ?? "general");
  const [flockId, setFlockId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newId] = useState(uuid);
  const unit = item ? t(`unit.${item.unit}` as "unit.kg") : "";
  const layerFlocks = flocks ?? [];
  const suppliers = (allSuppliers ?? []).filter((s) => !s.archived || s.id === supplierId);

  useEffect(() => {
    if (!params.id || !params.item) return;
    let cancelled = false;
    loadMove(params.id, params.item).then((m) => {
      if (cancelled || !m) return;
      setWas(m);
      setType(m.move_type === "return" ? "return" : "use");
      setDate(m.move_date);
      setQty(String(Number(m.quantity)));
      setAmount(m.total_cost === null ? "" : String(Number(m.total_cost)));
      setRefund(purchaseOwed(m) < 0 ? "credit" : "cash");
      setSupplierId(m.supplier_id ?? "");
      setModule(m.module ?? "general");
      setFlockId(m.flock_id);
      setNotes(m.notes ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [params.id, params.item]);

  const submit = async () => {
    if (!farm || (params.id && !was)) return;
    if (!item) return setError(t("stock.err.item"));
    const supplier = suppliers.find((s) => s.id === supplierId) ?? null;
    const r = stockMoveEntry({ type, date, qty, counted, onHand: Number(item.on_hand), module, flockId, notes, amount, refund, supplier }, farmToday());
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setDetail(null);
    if (!r.entry) {
      toast(t("stock.countMatches"));
      return router.back();
    }
    // More than there is can't leave the stock (offline it is only recorded: it already happened).
    const left = Number(item.on_hand) + (was ? Math.abs(Number(was.quantity)) : 0);
    if (type !== "adjust" && isOnline() && Math.abs(r.entry.quantity) > left) return setError(t("stock.err.notEnough", { n: n(Math.max(0, left)) }));
    const label = `${item.name} · ${n(Math.abs(r.entry.quantity))} ${unit}`;
    let res;
    if (was) {
      const before = was as unknown as Row;
      const patch = diff(r.entry, before);
      if (!Object.keys(patch).length) return router.back();
      setBusy(true);
      res = await save({
        kind: "update",
        farmId: farm.id,
        data: { table: "inventory_moves", id: was.id, patch, seen: was.updated_at ?? undefined, before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? null])), label },
      });
    } else {
      setBusy(true);
      res = await save({
        kind: "insert",
        farmId: farm.id,
        // client_id: the website's offline entries use it against double counting; the same id here.
        data: { table: "inventory_moves", row: { id: newId, client_id: newId, item_id: item.id, ...r.entry }, label },
      });
    }
    setBusy(false);
    if (res.status === "error") {
      setError(t("common.error"));
      setDetail(res.error);
      return;
    }
    toast(res.status === "queued" ? t("entry.queued") : t(was ? "stock.moveUpdated" : `stock.saved.${r.entry.move_type}`));
    router.back();
  };

  return (
    <FormScreen
      title={params.id ? t("stock.editMove") : (item?.name ?? t("stock.title"))}
      testID="stock-move-form"
      footer={
        <>
          <FormError message={error} detail={detail} />
          <Button mode="contained" icon="content-save-outline" onPress={submit} loading={busy} disabled={busy || Boolean(params.id && !was)} contentStyle={{ height: 50 }} testID="stock-move-save">
            {t("rec.save")}
          </Button>
        </>
      }
    >
      {!params.id && (
        <SegmentedButtons
          value={type}
          onValueChange={setType}
          buttons={[
            { value: "use", label: t("stock.use"), testID: "move-use" },
            { value: "adjust", label: t("stock.count"), testID: "move-adjust" },
            { value: "return", label: t("stock.move.return"), testID: "move-return" },
          ]}
        />
      )}
      {!params.item && <PickOne label={t("stock.colItem")} options={(data ?? []).filter((i) => !i.archived).map((i) => ({ value: i.id, label: i.name }))} value={itemId} onChange={setItemId} testID="move-item" />}
      {item && <Text variant="bodyMedium">{t("stock.onHandNow", { n: n(Number(item.on_hand), 2), unit })}</Text>}
      <DateField key={was?.id ?? "new"} value={date} onChange={setDate} />
      {type === "adjust" ? (
        <NumberField label={t("stock.counted")} value={counted} onChange={setCounted} affix={unit} testID="move-counted" />
      ) : (
        <NumberField label={type === "return" ? t("stock.returnQty") : t("stock.qty")} value={qty} onChange={setQty} affix={unit} testID="move-qty" />
      )}
      {type === "return" && (
        <>
          <NumberField label={t("stock.returnValue", { cur: currency })} value={amount} onChange={setAmount} icon="cash" testID="return-value" />
          <Label>{t("stock.refundHow")}</Label>
          <SegmentedButtons
            value={refund}
            onValueChange={(v) => setRefund(v as "credit" | "cash")}
            buttons={[
              { value: "credit", label: t("stock.refund.credit"), testID: "refund-credit" },
              { value: "cash", label: t("stock.refund.cash"), testID: "refund-cash" },
            ]}
          />
          <PickOne
            label={refund === "credit" ? t("sup.supplier") : t("sup.optional")}
            options={[
              ...(refund === "cash" ? [{ value: "", label: t("sup.none") }] : []),
              ...suppliers.map((s) => ({ value: s.id, label: Number(s.due) > 0 ? `${s.name} · ${t("sup.owes", { amount: money(Number(s.due), currency) })}` : s.name })),
            ]}
            value={supplierId}
            onChange={setSupplierId}
            testID="return-supplier"
          />
        </>
      )}
      {type === "use" && (
        <>
          <Label>{t("stock.usedFor")}</Label>
          <ChoiceChips options={STOCK_SECTIONS.map((s) => ({ value: s, label: t(`stock.sec.${s}`) }))} value={module} onChange={setModule} testID="move-section" />
          {module !== "dairy" && layerFlocks.length > 0 && (
            <>
              <Label>{t("stock.flock")}</Label>
              <ChoiceChips
                options={layerFlocks.map((f) => ({ value: f.id, label: f.name }))}
                value={flockId ?? ""}
                onChange={(v) => setFlockId(v === flockId ? null : v)}
                testID="move-flock"
              />
            </>
          )}
        </>
      )}
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("rec.notes")} value={notes} onChangeText={setNotes} multiline testID="move-notes" />
    </FormScreen>
  );
}
