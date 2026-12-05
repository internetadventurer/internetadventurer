/** One list's places (GET /lists/{id}), a hundred at a time, each opening in Maps. */
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Pressable, Text, View } from "react-native";
import { useApi, type Place } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { PoweredByFoursquare, Separator, Sources } from "@/components/ui";

export default function ListScreen() {
  const { c } = useTheme();
  const { id, name } = useLocalSearchParams<{ id: string; name: string }>();
  const api = useApi();
  const [places, setPlaces] = useState<(Place & { note?: string | null })[] | null>(null), [shown, setShown] = useState(100), [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ places: (Place & { note?: string | null })[] }>("GET", `/lists/${encodeURIComponent(id)}`).then((r) => setPlaces(r.places)).catch((e) => setError(e.message)); }, [api, id]);
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name ?? "List" }} />
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 16 }}>{error}</Text> : null}
      <FlatList data={(places ?? []).slice(0, shown)} keyExtractor={(p) => p.id} ItemSeparatorComponent={Separator}
        onEndReached={() => { if (places && shown < places.length) setShown(shown + 100); }}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityHint="Opens in Maps" disabled={item.lat == null}
            onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}`)}
            style={({ pressed }) => ({ padding: 14, backgroundColor: pressed ? c.surface : c.paper })}>
            <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{item.name}</Text>
            <Text style={{ fontSize: 13, color: c.muted }}>{[item.category, item.city, item.country].filter(Boolean).join(" · ")}</Text>
            {item.note ? <Text style={{ fontSize: 14, color: c.ink, marginTop: 4 }}>{item.note}</Text> : null}
          </Pressable>)}
        ListEmptyComponent={places ? <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>This list is empty.</Text> : <ActivityIndicator style={{ margin: 24 }} color={c.skyInk} />}
        ListFooterComponent={<>{places?.length ? <PoweredByFoursquare /> : null}<Sources>{places ? `${places.length.toLocaleString()} places on this list.` : ""}</Sources></>} />
    </View>
  );
}
