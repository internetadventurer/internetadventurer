/** Your lists: saved and liked places, lists you made or follow (GET /lists). */
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text } from "react-native";
import { ApiError, useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useTheme } from "@/lib/theme";
import { Separator, Sources } from "@/components/ui";

type List = { id: string; name: string; description: string | null; kind: string; places: number };
const KIND: Record<string, string> = { saved: "Saved", liked: "Liked", created: "Yours", followed: "Following" };

export default function Lists() {
  const { c } = useTheme();
  const api = useApi();
  const router = useRouter();
  const [lists, setLists] = useState<List[] | null>(null), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ lists: List[] }>("GET", "/lists").then((r) => setLists(r.lists))
      .catch((e) => setError(e instanceof ApiError && e.status === 403 ? "This app can't see your lists yet. Sign out and in again, and allow lists." : e.message));
  }, [api]);
  useLive(load, 300_000);
  return (
    <FlatList data={lists ?? []} keyExtractor={(l) => l.id} ItemSeparatorComponent={Separator} testID="lists"
      ListHeaderComponent={error ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 16 }}>{error}</Text> : undefined}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/lists/[id]", params: { id: item.id, name: item.name } })}
          style={({ pressed }) => ({ padding: 16, backgroundColor: pressed ? c.surface : c.paper })}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{item.name}</Text>
          <Text style={{ fontSize: 13, color: c.muted, marginTop: 2 }}>{[KIND[item.kind] ?? null, `${item.places.toLocaleString()} places`].filter(Boolean).join(" · ")}</Text>
        </Pressable>)}
      ListEmptyComponent={lists ? <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>No lists yet.</Text> : undefined}
      ListFooterComponent={<Sources>Your lists, from every import and the ones you make here.</Sources>} />
  );
}
