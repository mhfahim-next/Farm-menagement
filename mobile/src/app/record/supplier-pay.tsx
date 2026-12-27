import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, Text, TextInput, useTheme } from "react-native-paper";
import { ChoiceChips, DateField, Label, NumberField } from "@/components/fields";
import { FormError } from "@/components/form-error";
import { FormScreen } from "@/components/form-screen";
import { farmToday } from "@/lib/dates";
import { useOutbox } from "@/lib/outbox";
import { usePrefs } from "@/lib/prefs";
import { PAY_METHODS, paymentEntry, uuid } from "@/lib/records";
import { useSession } from "@/lib/session";
import { useSuppliers } from "@/lib/suppliers";
import { inputRadius } from "@/lib/theme";
import { useToast } from "@/lib/toast";

/** Money paid to a supplier against the due. Not an expense again: the purchase already was. */
export default function SupplierPay() {
  const { supplier } = useLocalSearchParams<{ supplier: string }>();
  const { t, money } = usePrefs();
  const theme = useTheme();
  const farm = useSession().current?.farm;
  const currency = farm?.currency ?? "BDT";
  const { data } = useSuppliers(farm?.id);
  const s = (data ?? []).find((x) => x.id === supplier);
  const due = Number(s?.due ?? 0);
  const { save } = useOutbox();
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [date, setDate] = useState(farmToday());
  const [notes, setNotes] = useState("");
  const [id] = useState(uuid);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!farm || !supplier) return;
    const r = paymentEntry({ buyerId: supplier, date, amount, method, notes }, farmToday());
    if (!r.ok) return setError(t(r.error));
    setError(null);
    setDetail(null);
    setBusy(true);
    const { buyer_id: supplier_id, ...rest } = r.entry;
    const res = await save({ kind: "insert", farmId: farm.id, data: { table: "supplier_payments", row: { id, supplier_id, ...rest }, label: `${t("sup.pay")} · ${s?.name ?? ""} · ${money(rest.amount, currency)}` } });
    setBusy(false);
    if (res.status === "error") {
      setError(t("common.error"));
      setDetail(res.error);
      return;
    }
    toast(res.status === "queued" ? t("entry.queued") : t("sup.paymentSaved"));
    router.back();
  };

  return (
    <FormScreen
      title={t("sup.pay")}
      testID="supplier-pay-form"
      footer={
        <>
          <FormError message={error} detail={detail} />
          <Button mode="contained" icon="cash-check" onPress={submit} loading={busy} disabled={busy} contentStyle={{ height: 50 }} testID="supplier-pay-save">
            {t("rec.save")}
          </Button>
        </>
      }
    >
      {s && (
        <Text variant="titleMedium">
          {s.name}
          <Text style={{ color: due > 0 ? theme.colors.error : theme.colors.onSurfaceVariant }}>{`  ·  ${due > 0 ? t("sup.owes", { amount: money(due, currency) }) : due < 0 ? t("sup.advanceGiven", { amount: money(-due, currency) }) : t("sup.clear")}`}</Text>
        </Text>
      )}
      <NumberField label={t("sale.amount")} value={amount} onChange={setAmount} icon="cash" testID="supplier-pay-amount" />
      {due > 0 && (
        <Button mode="text" compact style={{ alignSelf: "flex-start" }} onPress={() => setAmount(String(due))} testID="supplier-pay-full">
          {t("sale.payAll", { amount: money(due, currency) })}
        </Button>
      )}
      <Label>{t("sale.method")}</Label>
      <ChoiceChips options={PAY_METHODS.map((m) => ({ value: m, label: t(`pay.${m}`) }))} value={method} onChange={setMethod} testID="method" />
      <DateField value={date} onChange={setDate} />
      <TextInput outlineStyle={inputRadius} mode="outlined" label={t("rec.notes")} value={notes} onChangeText={setNotes} />
      <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
        {t("sup.payDesc")}
      </Text>
    </FormScreen>
  );
}
