/** One check-in (GET /checkins/{id}); one made here can have its note changed (PATCH) or be removed (DELETE). */
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, ScrollView, Text, TextInput, View } from "react-native";
import { useApi, when, type Checkin } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Button, PoweredByFoursquare } from "@/components/ui";

export default function CheckinScreen() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const router = useRouter();
  const [k, setK] = useState<Checkin | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api<{ checkin: Checkin }>("GET", `/checkins/${encodeURIComponent(id)}`).then((r) => { setK(r.checkin); setNote(r.checkin.note ?? ""); }).catch((e) => setMsg(e.message));
  }, [api, id]);

  if (!k) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>{msg ? <Text style={{ color: c.danger }}>{msg}</Text> : <ActivityIndicator color={c.skyInk} />}</View>;
  const p = k.place;
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api<{ checkin: Checkin }>("PATCH", `/checkins/${encodeURIComponent(k.id)}`, { note }); setK(r.checkin); setMsg("Saved."); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const remove = () => Alert.alert("Remove this check-in?", "It can't be brought back.", [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: async () => {
    try { await api("DELETE", `/checkins/${encodeURIComponent(k.id)}`); router.back(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  } }]);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} style={{ backgroundColor: c.surface }}>
      <Stack.Screen options={{ title: p.name }} />
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 26, fontWeight: "800", color: c.ink }}>{p.name}</Text>
        <Text style={{ color: c.muted }}>{[p.category, p.address, p.city, p.country].filter(Boolean).join(" · ")}</Text>
        <Text style={{ color: c.muted }}>{when(k)}{k.with.length ? ` · with ${k.with.join(", ")}` : ""} · {k.source === "foursquare" ? "from Foursquare" : "made here"}</Text>
      </View>
      {p.lat != null && p.lng != null ? <Button tone="plain" label="Open in Maps" onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`)} /> : null}
      {k.editable ? (
        <View style={{ gap: 10 }}>
          <TextInput value={note} onChangeText={setNote} multiline maxLength={280} placeholder="A note" accessibilityLabel="Note"
            style={{ backgroundColor: c.paper, borderRadius: 12, padding: 14, minHeight: 90, fontSize: 16, color: c.ink, textAlignVertical: "top" }} />
          <Button label={busy ? "Saving…" : "Save note"} onPress={save} disabled={busy || note === (k.note ?? "")} />
          <Button label="Remove check-in" tone="plain" onPress={remove} />
        </View>
      ) : k.note ? <Text style={{ fontSize: 16, color: c.ink }}>{k.note}</Text> : null}
      {msg ? <Text accessibilityRole="alert" style={{ color: msg === "Saved." ? c.seaInk : c.danger }}>{msg}</Text> : null}
      {k.source === "foursquare" ? <PoweredByFoursquare /> : null}
    </ScrollView>
  );
}
