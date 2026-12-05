/** One trip: its check-ins in order (GET /checkins between the trip's first and last day). */
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Text, View } from "react-native";
import { qs, useApi, type Checkin } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { CheckinRow, PoweredByFoursquare, Separator, Sources } from "@/components/ui";

export default function TripScreen() {
  const { c } = useTheme();
  const { name, start, end } = useLocalSearchParams<{ id: string; name: string; start: string; end: string }>();
  const api = useApi();
  const router = useRouter();
  const [items, setItems] = useState<Checkin[] | null>(null), [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ checkins: Checkin[] }>("GET", `/checkins${qs({ from: start, to: end, limit: 200 })}`).then((r) => setItems([...r.checkins].reverse())).catch((e) => setError(e.message));
  }, [api, start, end]);
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name ?? "Trip" }} />
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 16 }}>{error}</Text> : undefined}
      <FlatList data={items ?? []} keyExtractor={(k) => k.id} ItemSeparatorComponent={Separator}
        ListHeaderComponent={<Text style={{ padding: 16, color: c.muted }}>{start}{end !== start ? ` to ${end}` : ""}{items ? ` · ${items.length} check-ins` : ""}</Text>}
        renderItem={({ item }) => <CheckinRow k={item} onPress={() => router.push({ pathname: "/checkin/[id]", params: { id: item.id } })} />}
        ListEmptyComponent={items ? undefined : <ActivityIndicator style={{ margin: 24 }} color={c.skyInk} />}
        ListFooterComponent={<>{items?.some((k) => k.source === "foursquare") ? <PoweredByFoursquare /> : null}<Sources>Your own check-ins on these days.</Sources></>} />
    </View>
  );
}
