import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button, Card, HelperText, SegmentedButtons, Text, TextInput, useTheme } from "react-native-paper";
import { DateField, Label, NumberField } from "@/components/fields";
import { FormError } from "@/components/form-error";
import { FormScreen } from "@/components/form-screen";
import { PhotoPicker } from "@/components/photo-picker";
import { PickOne } from "@/components/pick-one";
import { useStock } from "@/lib/data";
import { farmToday } from "@/lib/dates";
import { useOutbox } from "@/lib/outbox";
import { diff, type Row } from "@/lib/outbox-core";
import { keepPhoto } from "@/lib/photos";
import { parseNumber } from "@/lib/entries";
import { usePrefs } from "@/lib/prefs";
import { purchaseEntries, purchaseTotal, uuid, type PurchaseLine } from "@/lib/records";
import { useSession } from "@/lib/session";
import { loadMove, openReceipt, useSuppliers, type EditableMove } from "@/lib/suppliers";
import { inputRadius } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { NEW_SUPPLIER, PAY_MODES, purchaseOwed, purchasePaid, type PayMode } from "@/lib/trade";

type Line = PurchaseLine & { id: string; withExpiry: boolean };
const blank = (itemId = ""): Line => ({ id: uuid(), itemId, qty: "", price: "", amount: "", expiry: "", withExpiry: false });
const text = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(Number(v)));

/**
 * A purchase: one or more items from one supplier, how much was paid, and
 * (optional) when the rest is to be paid, expiry dates and a photo of the
 * receipt. With `id` it corrects one that was recorded before.
 */
export default function PurchaseForm() {
  const params = useLocalSearchParams<{ item?: string; supplier?: string; id?: string }>();
  const { t, money } = usePrefs();
  const theme = useTheme();
  const toast = useToast();
  const farm = useSession().current?.farm;
  const currency = farm?.currency ?? "BDT";
  const { data: stock } = useStock(farm?.id);
  const { data: suppliers } = useSuppliers(farm?.id);
  const { save } = useOutbox();

  const [was, setWas] = useState<EditableMove | null>(null);
  const [date, setDate] = useState(farmToday());
  const [lines, setLines] = useState<Line[]>([blank(params.id ? "" : params.item)]);
  const [mode, setMode] = useState<PayMode>("full");
  const [paid, setPaid] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [supplierId, setSupplierId] = useState(params.supplier ?? "");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [keepOld, setKeepOld] = useState(true);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The same ids when "Save" is pressed again after a failure, so nothing is saved twice.
  const newSupplierId = useRef(uuid());
  const receiptId = useRef(uuid());

  useEffect(() => {
    if (!params.id || !params.item) return;
    let cancelled = false;
    loadMove(params.id, params.item).then((m) => {
      if (cancelled || !m) return;
      const owed = purchaseOwed(m);
      const total = Number(m.total_cost ?? 0);
      setWas(m);
      setDate(m.move_date);
      setLines([{ id: m.id, itemId: m.item_id, qty: text(m.quantity), price: text(m.unit_cost), amount: text(m.total_cost), expiry: m.expiry_date ?? "", withExpiry: Boolean(m.expiry_date) }]);
      setMode(owed <= 0 ? "full" : owed >= total ? "none" : "part");
      setPaid(owed > 0 && owed < total ? text(m.paid_amount) : "");
      setDueDate(m.due_date ?? "");
      setSupplierId(m.supplier_id ?? "");
      setNotes(m.notes ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, [params.id, params.item]);

  const set = (id: string, change: Partial<Line>) => setLines((all) => all.map((l) => (l.id === id ? { ...l, ...change } : l)));
  const items = (stock ?? []).filter((i) => !i.archived || lines.some((l) => l.itemId === i.id));
  const unitOf = (id: string) => {
    const i = items.find((x) => x.id === id);
    return i ? t(`unit.${i.unit}` as "unit.kg") : "";
  };
  const totals = lines.map(purchaseTotal).filter((x) => x !== null);
  const total = totals.length ? Math.round(totals.reduce((s, x) => s + x, 0) * 100) / 100 : null;
  const paidNow = total === null ? null : purchasePaid(mode, total, paid.trim() === "" ? 0 : parseNumber(paid));
  const known = (suppliers ?? []).filter((s) => !s.archived || s.id === supplierId);
  const picked = known.find((s) => s.id === supplierId);
  const oldPhoto = keepOld ? (was?.photo_path ?? null) : null;

  const submit = async () => {
    if (!farm || (params.id && !was)) return;
    const name = newName.trim();
    if (supplierId === NEW_SUPPLIER && !name) return setError(t("sup.errName"));
    // A "new" supplier that is already in the list is that one.
    const same = supplierId === NEW_SUPPLIER ? (suppliers ?? []).find((s) => s.name.trim().toLowerCase() === name.toLowerCase()) : undefined;
    const fresh = supplierId === NEW_SUPPLIER && !same;
    const supplier = same ?? (fresh ? { id: newSupplierId.current, name } : picked) ?? null;
    const path = photo ? `${farm.id}/${uuid()}.jpg` : oldPhoto;
    const r = purchaseEntries({ date, lines: lines.map((l) => (l.withExpiry ? l : { ...l, expiry: "" })), mode, paid, supplier, dueDate, notes, photoPath: path }, farmToday());
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setDetail(null);
    setBusy(true);
    const fail = (reason: string) => {
      setBusy(false);
      setError(t("common.error"));
      setDetail(reason);
    };
    if (fresh) {
      const s = await save({ kind: "insert", farmId: farm.id, data: { table: "suppliers", row: { id: supplier!.id, name, phone: newPhone.trim() || null }, label: `${t("sup.supplier")} · ${name}` } });
      if (s.status === "error") return fail(s.error);
    }
    const receipts = photo && path ? [{ uri: keepPhoto(photo), path }] : undefined;
    const label = `${t("stock.buy")} · ${r.rows.map((x) => items.find((i) => i.id === x.item_id)?.name ?? "").join(", ")}`;
    let res;
    if (was) {
      const before = was as unknown as Row;
      const patch = diff(r.rows[0], before);
      if (!Object.keys(patch).length) return router.back();
      res = await save({
        kind: "update",
        farmId: farm.id,
        data: { table: "inventory_moves", id: was.id, patch, seen: was.updated_at ?? undefined, before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? null])), receipts, label },
      });
    } else {
      const receipt_id = r.rows.length > 1 ? receiptId.current : null;
      const [row, ...more] = r.rows.map((x, i) => ({ id: lines[i].id, client_id: lines[i].id, move_type: "purchase", receipt_id, ...x }));
      res = await save({ kind: "insert", farmId: farm.id, data: { table: "inventory_moves", row, ...(more.length && { more }), receipts, label } });
    }
    if (res.status === "error") return fail(res.error);
    setBusy(false);
    toast(res.status === "queued" ? t("entry.queued") : t(was ? "stock.moveUpdated" : "stock.saved.purchase"));
    router.back();
  };

  return (
    <FormScreen
      title={params.id ? t("stock.editMove") : t("sup.buyMore")}
      testID="purchase-form"
      footer={
        <>
          <FormError message={error} detail={detail} />
          <Button mode="contained" icon="content-save-outline" onPress={submit} loading={busy} disabled={busy || Boolean(params.id && !was)} contentStyle={{ height: 50 }} testID="purchase-save">
            {total !== null ? `${t("rec.save")} · ${money(total, currency)}` : t("rec.save")}
          </Button>
        </>
      }
    >
      <DateField key={was?.id ?? "new"} value={date} onChange={setDate} />
      {lines.map((l, i) => {
        const unit = unitOf(l.itemId);
        const body = (
          <View style={{ gap: 10 }}>
            <PickOne label={lines.length > 1 ? t("stock.lineN", { n: i + 1 }) : t("stock.colItem")} options={items.map((x) => ({ value: x.id, label: x.name }))} value={l.itemId} onChange={(v) => set(l.id, { itemId: v })} testID={`line${i}-item`} />
            <NumberField label={t("stock.qty")} value={l.qty} onChange={(v) => set(l.id, { qty: v })} affix={unit} testID={`line${i}-qty`} />
            <NumberField label={t("stock.unitPrice", { unit })} value={l.price} onChange={(v) => set(l.id, { price: v })} testID={`line${i}-price`} />
            {l.price.trim() === "" ? (
              <NumberField label={t("stock.total")} value={l.amount} onChange={(v) => set(l.id, { amount: v })} testID={`line${i}-amount`} />
            ) : (
              purchaseTotal(l) !== null && <Text variant="titleSmall">{`${t("bill.total")}: ${money(purchaseTotal(l)!, currency)}`}</Text>
            )}
            {l.withExpiry ? (
              <>
                <DateField label={t("stock.expiryOptional")} value={l.expiry} onChange={(v) => set(l.id, { expiry: v })} optional ahead={[]} testID={`line${i}-expiry`} />
                <HelperText type="info" visible padding="none">
                  {t("stock.expiryHint")}
                </HelperText>
              </>
            ) : (
              <Button mode="text" icon="calendar-plus" compact style={{ alignSelf: "flex-start" }} onPress={() => set(l.id, { withExpiry: true })} testID={`line${i}-add-expiry`}>
                {t("stock.expiryAdd")}
              </Button>
            )}
            {lines.length > 1 && (
              <Button mode="text" icon="close" compact textColor={theme.colors.error} style={{ alignSelf: "flex-start" }} onPress={() => setLines((all) => all.filter((x) => x.id !== l.id))}>
                {t("stock.lineRemove")}
              </Button>
            )}
          </View>
        );
        return lines.length > 1 ? (
          <Card key={l.id} mode="outlined">
            <Card.Content>{body}</Card.Content>
          </Card>
        ) : (
          <View key={l.id}>{body}</View>
        );
      })}
      {!params.id && lines.length < 20 && (
        <Button mode="outlined" icon="plus" onPress={() => setLines((all) => [...all, blank()])} testID="add-line">
          {t("stock.lineAdd")}
        </Button>
      )}
      {lines.length > 1 && total !== null && <Text variant="titleMedium" testID="purchase-total">{`${t("stock.receiptTotal")}: ${money(total, currency)}`}</Text>}

      <Label>{t("sup.payHow")}</Label>
      <SegmentedButtons value={mode} onValueChange={(v) => setMode(v as PayMode)} buttons={PAY_MODES.map((m) => ({ value: m, label: t(`sup.mode.${m}`), testID: `mode-${m}` }))} />
      {mode === "part" && <NumberField label={t("sup.paidNow", { cur: currency })} value={paid} onChange={setPaid} icon="cash" testID="purchase-paid" />}
      {mode !== "full" && total !== null && (
        <Text style={{ color: theme.colors.error }} testID="will-owe">
          {paidNow === null ? t("sup.tooMuch") : t("sup.willOwe", { amount: money(total - paidNow, currency) })}
        </Text>
      )}
      <PickOne
        label={mode === "full" ? t("sup.optional") : t("sup.needed")}
        options={[...(mode === "full" ? [{ value: "", label: t("sup.none") }] : []), ...known.map((s) => ({ value: s.id, label: s.name })), { value: NEW_SUPPLIER, label: t("sup.addNew") }]}
        value={supplierId}
        onChange={setSupplierId}
        testID="purchase-supplier"
      />
      {picked && !was && Number(picked.due) !== 0 && (
        <HelperText type="info" visible padding="none">
          {Number(picked.due) > 0 ? t("sup.alreadyOwe", { amount: money(Number(picked.due), currency) }) : t("sup.hasAdvance", { amount: money(-Number(picked.due), currency) })}
        </HelperText>
      )}
      {supplierId === NEW_SUPPLIER && (
        <>
          <TextInput outlineStyle={inputRadius} mode="outlined" label={t("sup.name")} value={newName} onChangeText={setNewName} maxLength={80} testID="new-supplier" />
          <TextInput outlineStyle={inputRadius} mode="outlined" label={t("sale.phone")} value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" maxLength={20} />
        </>
      )}
      {mode !== "full" && (
        <>
          <DateField key={`due-${was?.id ?? "new"}`} label={t("sup.dueDate")} value={dueDate} onChange={setDueDate} optional ahead={[7, 15, 30]} testID="purchase-due" />
          <HelperText type="info" visible padding="none">
            {t("sup.dueDateHint")}
          </HelperText>
        </>
      )}
      <Label>{t("stock.photoOptional")}</Label>
      {oldPhoto && !photo ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button mode="outlined" icon="image" onPress={() => openReceipt(oldPhoto).catch(() => toast(t("common.error")))}>
            {t("stock.photo")}
          </Button>
          <Button mode="text" icon="delete-outline" textColor={theme.colors.error} onPress={() => setKeepOld(false)}>
            {t("photo.remove")}
          </Button>
        </View>
      ) : (
        <PhotoPicker uri={photo} onPick={setPhoto} onRemove={() => setPhoto(null)} receipt />
      )}
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("rec.notes")} value={notes} onChangeText={setNotes} multiline testID="purchase-notes" />
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        {t("stock.financeNote")}
      </Text>
      {items.length === 0 && <Text>{t("stock.empty")}</Text>}
    </FormScreen>
  );
}
