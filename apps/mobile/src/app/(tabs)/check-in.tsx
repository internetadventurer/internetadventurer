/**
 * Check in: your position (asked for while the app is open, never in the background), the places near it (yours
 * first, then the open reference: GET /checkins/places), a note, and POST /checkins. Or name a new place here.
 */
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { qs, useApi, type Checkin, type Place } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Button, PoweredByFoursquare, Separator } from "@/components/ui";

type Nearby = { yours: Place[]; reference: Place[]; city?: { name: string } | null };

export default function CheckIn() {
  const { c } = useTheme();
  const api = useApi();
  const router = useRouter();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [status, setStatus] = useState<"asking" | "denied" | "ready" | "error">("asking");
  const [q, setQ] = useState("");
  const [near, setNear] = useState<Nearby | null>(null);
  const [picked, setPicked] = useState<Place | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const locate = useCallback(async () => {
    setStatus("asking");
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) { setStatus("denied"); return; }
    try {
      const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setPos({ lat: l.coords.latitude, lng: l.coords.longitude }); setStatus("ready");
    } catch { setStatus("error"); }
  }, []);
  useEffect(() => { locate(); }, [locate]);

  useEffect(() => {
    if (!pos) return;
    const t = setTimeout(() => {
      api<Nearby>("GET", `/checkins/places${qs({ lat: pos.lat.toFixed(5), lng: pos.lng.toFixed(5), q: q.trim() })}`).then(setNear).catch((e) => setMsg(String(e.message ?? e)));
    }, 250);
    return () => clearTimeout(t);
  }, [api, pos, q]);

  const send = async () => {
    if (!pos) return;
    setBusy(true); setMsg(null);
    try {
      const body = picked ? { venue_id: picked.id, note: note.trim() || undefined } : { name: q.trim(), lat: pos.lat, lng: pos.lng, note: note.trim() || undefined };
      const made = await api<Checkin>("POST", "/checkins", { ...body, utc_offset_minutes: -new Date().getTimezoneOffset() });
      setPicked(null); setNote(""); setQ("");
      router.push({ pathname: "/checkin/[id]", params: { id: made.id } });
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  if (status === "denied") return (
    <View style={{ flex: 1, padding: 24, gap: 12, justifyContent: "center" }}>
      <Text style={{ fontSize: 16, color: c.ink }}>Checking in needs your location while the app is open. Allow it in Settings, then try again.</Text>
      <Button label="Try again" onPress={locate} />
    </View>
  );
  if (!pos) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}><ActivityIndicator color={c.skyInk} /><Text style={{ color: c.muted }}>{status === "error" ? "Couldn't find you." : "Finding you…"}</Text></View>;

  const places = [...(near?.yours ?? []), ...(near?.reference ?? []).filter((r) => !(near?.yours ?? []).some((y) => y.id === r.id))];
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      {picked ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 13, color: c.muted }}>Checking in at</Text>
          <Text style={{ fontSize: 22, fontWeight: "700", color: c.ink }}>{picked.name}</Text>
          <TextInput value={note} onChangeText={setNote} placeholder="Add a note (optional)" multiline maxLength={280} accessibilityLabel="Note"
            style={{ backgroundColor: c.paper, borderRadius: 12, padding: 14, minHeight: 90, fontSize: 16, color: c.ink, textAlignVertical: "top" }} />
          {msg ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{msg}</Text> : null}
          <Button label={busy ? "Checking in…" : "Check in"} onPress={send} disabled={busy} testID="send-checkin" />
          <Button label="Pick another place" tone="plain" onPress={() => setPicked(null)} />
        </View>
      ) : (
        <>
          <View style={{ padding: 12, backgroundColor: c.paper, borderBottomWidth: 1, borderColor: c.line }}>
            <TextInput value={q} onChangeText={setQ} placeholder={near?.city?.name ? `Search near you in ${near.city.name}` : "Search places near you"} autoCorrect={false}
              accessibilityLabel="Search nearby places" style={{ backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: c.ink }} />
          </View>
          <FlatList data={places} keyExtractor={(p) => p.id} ItemSeparatorComponent={Separator}
            renderItem={({ item }) => (
              <Pressable accessibilityRole="button" onPress={() => setPicked(item)} style={({ pressed }) => ({ padding: 14, backgroundColor: pressed ? c.surface : c.paper })}>
                <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{item.name}</Text>
                <Text style={{ fontSize: 13, color: c.muted }}>{[item.category, item.distance_m != null ? `${Math.round(item.distance_m)} m` : null, (near?.yours ?? []).some((y) => y.id === item.id) ? "been here" : null].filter(Boolean).join(" · ")}</Text>
              </Pressable>)}
            ListFooterComponent={<>
              {q.trim().length > 1 ? <View style={{ padding: 16 }}><Button label={busy ? "Checking in…" : `Check in at “${q.trim()}” here`} tone="plain" disabled={busy} onPress={send} /></View> : null}
              {places.length ? <PoweredByFoursquare /> : null}
            </>}
            ListEmptyComponent={near ? <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>No places found nearby. Type a name to add one.</Text> : <ActivityIndicator style={{ margin: 24 }} color={c.skyInk} />}
          />
          {msg ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 12 }}>{msg}</Text> : null}
        </>
      )}
    </View>
  );
}
