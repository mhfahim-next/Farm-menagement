import { useState } from "react";
import { View } from "react-native";
import { Chip, Searchbar } from "react-native-paper";
import { ChoiceChips, Label } from "@/components/fields";
import { usePrefs } from "@/lib/prefs";

/** One choice out of a list that may be long: folds away once chosen, and can be searched. */
export function PickOne({ label, options, value, onChange, testID }: { label: string; options: { value: string; label: string; icon?: string }[]; value: string; onChange: (v: string) => void; testID?: string }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const chosen = options.find((o) => o.value === value);
  const find = q.trim().toLowerCase();
  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setQ("");
  };
  return (
    <View style={{ gap: 8 }}>
      <Label>{label}</Label>
      {chosen && !open ? (
        <Chip selected showSelectedCheck closeIcon="chevron-down" onClose={() => setOpen(true)} onPress={() => setOpen(true)} style={{ alignSelf: "flex-start", minHeight: 40, justifyContent: "center" }} testID={testID && `${testID}-chosen`}>
          {chosen.label}
        </Chip>
      ) : (
        <>
          {options.length > 10 && <Searchbar placeholder={t("animals.search")} value={q} onChangeText={setQ} mode="bar" style={{ height: 48 }} inputStyle={{ minHeight: 0 }} />}
          <ChoiceChips options={find ? options.filter((o) => o.label.toLowerCase().includes(find)) : options} value={value} onChange={pick} testID={testID} />
        </>
      )}
    </View>
  );
}
