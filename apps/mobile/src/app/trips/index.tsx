/** Every trip found in your history, newest first (GET /trips), a hundred at a time. */
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text } from "react-native";
import { useApi } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useTheme } from "@/lib/theme";
import { Separator, Sources } from "@/components/ui";

export type Trip = { id: string; name: string; start: string; end: string; days: number; countries: string[] };
export const span = (t: Trip) => `${t.start}${t.end !== t.start ? ` to ${t.end}` : ""} · ${t.days} ${t.days === 1 ? "day" : "days"}${t.countries.length ? ` · ${t.countries.join(", ")}` : ""}`;

export default function Trips() {
  const { c } = useTheme();
  const api = useApi();
  const router = useRouter();
  const [trips, setTrips] = useState<Trip[] | null>(null), [shown, setShown] = useState(100), [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ trips: Trip[] }>("GET", "/trips").then((r) => setTrips([...r.trips].sort((a, b) => b.start.localeCompare(a.start)))).catch((e) => setError(e.message));
  }, [api]);
  useLive(load, 300_000);
  return (
    <FlatList data={(trips ?? []).slice(0, shown)} keyExtractor={(t) => t.id} ItemSeparatorComponent={Separator} testID="trips"
      ListHeaderComponent={error ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 16 }}>{error}</Text> : undefined}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/trips/[id]", params: { id: item.id, name: item.name, start: item.start, end: item.end } })}
          style={({ pressed }) => ({ padding: 16, backgroundColor: pressed ? c.surface : c.paper })}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: c.ink }}>{item.name}</Text>
          <Text style={{ fontSize: 13, color: c.muted, marginTop: 2 }}>{span(item)}</Text>
        </Pressable>)}
      onEndReached={() => { if (trips && shown < trips.length) setShown(shown + 100); }}
      ListEmptyComponent={trips ? <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>No trips yet: they're found when you're away from home for a night or more.</Text> : undefined}
      ListFooterComponent={<Sources>Trips are found in your own check-ins: time away from home, grouped by days.</Sources>} />
  );
}
