/**
 * @purpose The shared pieces every screen uses: a check-in row, a chip, buttons, a stat tile, a card, and the
 *   Foursquare credit, all in the brand's colours for the current theme.
 * @why One action per view: `Button` is the primary (navy, the action colour) and appears once a screen; everything
 *   else is a quiet button. Colours come from the theme, never a hex here.
 */
import { Linking, Pressable, Text, View, type ViewStyle } from "react-native";
import { useTheme } from "@/lib/theme";
import { when, type Checkin } from "@/lib/api";

export function CheckinRow(props: { k: Checkin; onPress?: () => void }) {
  const { c } = useTheme();
  const p = props.k.place;
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, backgroundColor: pressed ? c.surface : c.paper })}>
      <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }} numberOfLines={1}>{p.name}</Text>
      <Text style={{ fontSize: 13, color: c.muted, marginTop: 2 }} numberOfLines={1}>{[p.category, p.city, p.country].filter(Boolean).join(" · ")}</Text>
      <Text style={{ fontSize: 12, color: c.muted, marginTop: 2 }}>{when(props.k)}{props.k.with.length ? ` · with ${props.k.with.join(", ")}` : ""}</Text>
      {props.k.note ? <Text style={{ fontSize: 14, color: c.ink, marginTop: 4 }} numberOfLines={2}>{props.k.note}</Text> : null}
    </Pressable>
  );
}

export function Chip(props: { label: string; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: props.on }} onPress={props.onPress}
      style={{ paddingHorizontal: 12, paddingVertical: 6, minHeight: 32, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: props.on ? c.skyInk : c.fieldBorder, backgroundColor: props.on ? c.skySoft : c.paper }}>
      <Text style={{ fontSize: 13, color: c.ink, fontWeight: props.on ? "700" : "400" }}>{props.label}</Text>
    </Pressable>
  );
}

export function Button(props: { label: string; onPress: () => void; disabled?: boolean; tone?: "primary" | "plain"; style?: ViewStyle; testID?: string }) {
  const { c } = useTheme();
  const primary = props.tone !== "plain";
  return (
    <Pressable accessibilityRole="button" disabled={props.disabled} onPress={props.onPress} testID={props.testID}
      style={({ pressed }) => [{ borderRadius: 999, paddingVertical: 14, alignItems: "center", backgroundColor: primary ? c.action : c.paper, borderWidth: primary ? 0 : 1, borderColor: c.line, opacity: props.disabled ? 0.5 : pressed ? 0.85 : 1 }, props.style]}>
      <Text style={{ color: primary ? c.onAction : c.ink, fontWeight: "700", fontSize: 16 }}>{props.label}</Text>
    </Pressable>
  );
}

export function Card(props: { children: React.ReactNode; style?: ViewStyle; testID?: string }) {
  const { c } = useTheme();
  return <View testID={props.testID} style={[{ backgroundColor: c.paper, borderRadius: 16, borderWidth: 1, borderColor: c.line, padding: 16, gap: 8 }, props.style]}>{props.children}</View>;
}

export function Heading(props: { children: React.ReactNode; eyebrow?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 2 }}>
      {props.eyebrow ? <Text style={{ fontSize: 12, fontWeight: "700", letterSpacing: 0.8, textTransform: "uppercase", color: c.skyInk }}>{props.eyebrow}</Text> : null}
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "800", color: c.ink }}>{props.children}</Text>
    </View>
  );
}

export function Stat(props: { label: string; value: number | null | undefined }) {
  const { c } = useTheme();
  return (
    <View style={{ flexBasis: "30%", flexGrow: 1, backgroundColor: c.surface, borderRadius: 12, padding: 12 }} accessible accessibilityLabel={`${props.label}: ${props.value ?? "unknown"}`}>
      <Text style={{ fontSize: 24, fontWeight: "800", color: c.ink, fontVariant: ["tabular-nums"] }}>{props.value == null ? "–" : props.value.toLocaleString()}</Text>
      <Text style={{ fontSize: 13, color: c.muted }}>{props.label}</Text>
    </View>
  );
}

export function Separator() {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.line, marginLeft: 16 }} />;
}

/** Where a screen's data comes from: the last thing on every screen, as on the web. */
export function Sources(props: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <Text style={{ fontSize: 12, color: c.muted, padding: 16, textAlign: "center" }}>{props.children}</Text>;
}

/** Foursquare's terms ask for this credit on every screen that shows its place data (Places API EULA 2.2): the
 * check-ins list, the check-in picker and a check-in, for members whose history or places came from Foursquare. */
export function PoweredByFoursquare() {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL("https://foursquare.com")} style={{ flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center", paddingVertical: 12 }} testID="fsq-credit">
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c.beacon, transform: [{ rotate: "45deg" }] }} />
      <Text style={{ fontSize: 12, color: c.muted }}>Powered by <Text style={{ fontWeight: "700", color: c.ink }}>Foursquare</Text></Text>
    </Pressable>
  );
}
