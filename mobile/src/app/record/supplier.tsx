import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, Checkbox, HelperText, TextInput } from "react-native-paper";
import { FormError } from "@/components/form-error";
import { FormScreen } from "@/components/form-screen";
import { useOutbox } from "@/lib/outbox";
import { usePrefs } from "@/lib/prefs";
import { supplierEntry, uuid } from "@/lib/records";
import { useSession } from "@/lib/session";
import { useSuppliers } from "@/lib/suppliers";
import { inputRadius } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import type { Supplier } from "@/lib/trade";

/** A shop or trader stock is bought from: new, or their details. */
export default function SupplierForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const farm = useSession().current?.farm;
  const { data } = useSuppliers(farm?.id);
  const s = id ? (data ?? []).find((x) => x.id === id) : undefined;
  if (id && !s) return null;
  return <Fields key={id ?? "new"} s={s} all={data ?? []} />;
}

function Fields({ s, all }: { s?: Supplier; all: Supplier[] }) {
  const { t } = usePrefs();
  const farm = useSession().current?.farm;
  const toast = useToast();
  const { save } = useOutbox();
  const [name, setName] = useState(s?.name ?? "");
  const [phone, setPhone] = useState(s?.phone ?? "");
  const [opening, setOpening] = useState(Number(s?.opening_due ?? 0) ? String(Number(s!.opening_due)) : "");
  const [notes, setNotes] = useState(s?.notes ?? "");
  const [archived, setArchived] = useState(Boolean(s?.archived));
  const [newId] = useState(uuid);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!farm) return;
    const r = supplierEntry({ name, phone, opening, notes });
    if (!r.ok) return setError(t(r.error));
    if (all.some((x) => x.id !== s?.id && x.name.trim().toLowerCase() === r.entry.name.toLowerCase())) return setError(t("sup.errTaken"));
    setError(null);
    setDetail(null);
    setBusy(true);
    const label = `${t("sup.supplier")} · ${r.entry.name}`;
    const res = await save(
      s
        ? { kind: "update", farmId: farm.id, data: { table: "suppliers", id: s.id, patch: { ...r.entry, archived }, label } }
        : { kind: "insert", farmId: farm.id, data: { table: "suppliers", row: { id: newId, ...r.entry }, label } },
    );
    setBusy(false);
    if (res.status === "error") {
      setError(t("common.error"));
      setDetail(res.error);
      return;
    }
    toast(res.status === "queued" ? t("entry.queued") : t("sup.saved"));
    router.back();
  };

  return (
    <FormScreen
      title={s ? t("sup.edit") : t("sup.new")}
      testID="supplier-form"
      footer={
        <>
          <FormError message={error} detail={detail} />
          <Button mode="contained" icon="content-save-outline" onPress={submit} loading={busy} disabled={busy} contentStyle={{ height: 50 }} testID="supplier-save">
            {t("rec.save")}
          </Button>
        </>
      }
    >
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("sup.name")} value={name} onChangeText={setName} maxLength={80} testID="supplier-name" />
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("sale.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} testID="supplier-phone" />
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("sup.opening", { cur: farm?.currency ?? "BDT" })} value={opening} onChangeText={setOpening} keyboardType="numbers-and-punctuation" testID="supplier-opening" />
      <HelperText type="info" visible padding="none">
        {t("sup.openingHint")}
      </HelperText>
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("rec.notes")} value={notes} onChangeText={setNotes} multiline maxLength={500} />
      {s && <Checkbox.Item label={t("sup.archive")} status={archived ? "checked" : "unchecked"} onPress={() => setArchived(!archived)} position="leading" labelStyle={{ textAlign: "left" }} testID="supplier-archive" />}
    </FormScreen>
  );
}
