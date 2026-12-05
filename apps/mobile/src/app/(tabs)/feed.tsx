/** The social timeline (GET /feed): your circles' check-ins in full, and public members' at city level, newest first. */
import { useCallback, useState } from "react";
import { FlatList, Image, RefreshControl, Text, View } from "react-native";
import { ApiError, useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useTheme } from "@/lib/theme";
import { Separator, Sources } from "@/components/ui";

type Item = { id: string; at: number; name: string | null; city: string | null; note: string | null; with: string[]; by: { id: string; name: string; handle: string | null; photo: string | null } };

export default function Feed() {
  const { c } = useTheme();
  const api = useApi();
  const [items, setItems] = useState<Item[] | null>(null), [error, setError] = useState<string | null>(null), [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => {
    api<{ checkins: Item[] }>("GET", "/feed").then((r) => { setItems(r.checkins); setError(null); })
      .catch((e) => setError(e instanceof ApiError && e.status === 403 ? "This app can't see your circles yet. Sign out and in again, and allow circles." : e.message))
      .finally(() => setRefreshing(false));
  }, [api]);
  useLive(load);
  return (
    <FlatList data={items ?? []} keyExtractor={(k) => k.id} ItemSeparatorComponent={Separator} testID="feed"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      ListHeaderComponent={error ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 16 }}>{error}</Text> : undefined}
      renderItem={({ item }) => (
        <View style={{ flexDirection: "row", gap: 12, padding: 14, backgroundColor: c.paper }}>
          {item.by.photo ? <Image source={{ uri: item.by.photo }} style={{ width: 36, height: 36, borderRadius: 18 }} accessibilityIgnoresInvertColors /> : <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.surface }} />}
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.ink, fontSize: 15 }}><Text style={{ fontWeight: "700" }}>{item.by.name}</Text>
              {item.name ? <> at <Text style={{ fontWeight: "700" }}>{item.name}</Text>{item.city ? `, ${item.city}` : ""}</> : item.city ? <> in <Text style={{ fontWeight: "700" }}>{item.city}</Text></> : null}</Text>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 2 }}>{new Date(item.at * 1000).toLocaleString()}{item.name ? "" : " · city only"}</Text>
            {item.note ? <Text style={{ color: c.ink, marginTop: 4 }}>“{item.note}”</Text> : null}
          </View>
        </View>)}
      ListEmptyComponent={items ? <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>Nothing shared yet. Add people to your circles on the web.</Text> : undefined}
      ListFooterComponent={<Sources>Your circles see what you share with them; public check-ins show only their city.</Sources>} />
  );
}
