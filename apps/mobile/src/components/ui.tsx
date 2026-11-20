/** Small shared pieces: a check-in row, a chip, a primary button. */
import { Linking, Pressable, Text, View, type ViewStyle } from "react-native";
import { C } from "@/lib/config";
import { when, type Checkin } from "@/lib/api";

export function CheckinRow(props: { k: Checkin; onPress?: () => void }) {
  const p = props.k.place;
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? C.paper : C.card })}>
      <Text style={{ fontSize: 16, fontWeight: "600", color: C.ink }} numberOfLines={1}>{p.name}</Text>
      <Text style={{ fontSize: 13, color: C.muted, marginTop: 2 }} numberOfLines={1}>{[p.category, p.city, p.country].filter(Boolean).join(" · ")}</Text>
      <Text style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{when(props.k)}{props.k.with.length ? ` · with ${props.k.with.join(", ")}` : ""}</Text>
      {props.k.note ? <Text style={{ fontSize: 14, color: C.ink, marginTop: 4 }} numberOfLines={2}>{props.k.note}</Text> : null}
    </Pressable>
  );
}

export function Chip(props: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: props.on }} onPress={props.onPress}
      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: props.on ? C.primary : C.line, backgroundColor: props.on ? "#EEEBFF" : C.card }}>
      <Text style={{ fontSize: 13, color: props.on ? C.primary : C.ink, fontWeight: props.on ? "700" : "400" }}>{props.label}</Text>
    </Pressable>
  );
}

export function Button(props: { label: string; onPress: () => void; disabled?: boolean; tone?: "primary" | "plain"; style?: ViewStyle; testID?: string }) {
  const primary = props.tone !== "plain";
  return (
    <Pressable accessibilityRole="button" disabled={props.disabled} onPress={props.onPress} testID={props.testID}
      style={({ pressed }) => [{ borderRadius: 999, paddingVertical: 14, alignItems: "center", backgroundColor: primary ? C.primary : C.paper, opacity: props.disabled ? 0.5 : pressed ? 0.85 : 1 }, props.style]}>
      <Text style={{ color: primary ? "#fff" : C.ink, fontWeight: "700", fontSize: 16 }}>{props.label}</Text>
    </Pressable>
  );
}

export const Separator = () => <View style={{ height: 1, backgroundColor: C.line, marginLeft: 16 }} />;

/** Foursquare's terms ask for this credit on every screen that shows its place data (Places API EULA 2.2): the
 * check-ins list, the check-in picker and a check-in, for members whose history or places came from Foursquare. */
export function PoweredByFoursquare() {
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL("https://foursquare.com")} style={{ flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center", paddingVertical: 12 }} testID="fsq-credit">
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "#F94877", transform: [{ rotate: "45deg" }] }} />
      <Text style={{ fontSize: 12, color: C.muted }}>Powered by <Text style={{ fontWeight: "700", color: C.ink }}>Foursquare</Text></Text>
    </Pressable>
  );
}
