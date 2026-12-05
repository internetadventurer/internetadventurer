/**
 * Your check-ins, newest first: search the notes and place names, narrow to those made here or synced from
 * Foursquare, or to this year; pull to refresh, and older pages load as you scroll (GET /checkins with next_before).
 * The first page stays current while the screen is open.
 */
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, Text, TextInput, View } from "react-native";
import { qs, useApi, type Checkin, type CheckinQuery } from "@/lib/api";
import { useLive } from "@/lib/live";
import { useTheme } from "@/lib/theme";
import { CheckinRow, Chip, PoweredByFoursquare, Separator } from "@/components/ui";

type Page = { checkins: Checkin[]; next_before: number | null };
const YEAR = String(new Date().getFullYear());

export default function Checkins() {
  const { c } = useTheme();
  const api = useApi();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [source, setSource] = useState<CheckinQuery["source"]>();
  const [thisYear, setThisYear] = useState(false);
  const [items, setItems] = useState<Checkin[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  const filters = useCallback((): CheckinQuery => ({ q: q.trim() || undefined, source, from: thisYear ? `${YEAR}-01-01` : undefined, limit: 50 }), [q, source, thisYear]);

  const load = useCallback(async (before?: number) => {
    const mine = ++seq.current;
    setLoading(true); setError(null);
    try {
      const page = await api<Page>("GET", `/checkins${qs({ ...filters(), before })}`);
      if (mine !== seq.current) return;    // a newer search started meanwhile
      setItems((old) => (before ? [...old, ...page.checkins] : page.checkins));
      setNext(page.next_before);
    } catch (e) { if (mine === seq.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (mine === seq.current) { setLoading(false); setRefreshing(false); } }
  }, [api, filters]);

  // search as you type, after a short pause
  useEffect(() => { const t = setTimeout(() => load(), 300); return () => clearTimeout(t); }, [load]);
  // new check-ins appear while you look, unless you've scrolled into older pages
  useLive(useCallback(() => { if (items.length <= 50) load(); }, [items.length, load]));

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={{ padding: 12, gap: 10, backgroundColor: c.paper, borderBottomWidth: 1, borderColor: c.line }}>
        <TextInput value={q} onChangeText={setQ} placeholder="Search notes and places" clearButtonMode="while-editing" returnKeyType="search" autoCorrect={false}
          accessibilityLabel="Search check-ins" testID="search"
          style={{ backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: c.ink }} />
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Chip label="All" on={!source} onPress={() => setSource(undefined)} />
          <Chip label="Made here" on={source === "internetadventurer"} onPress={() => setSource("internetadventurer")} />
          <Chip label="Foursquare" on={source === "foursquare"} onPress={() => setSource("foursquare")} />
          <Chip label={YEAR} on={thisYear} onPress={() => setThisYear(!thisYear)} />
        </View>
      </View>
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger, padding: 16 }}>{error}</Text> : null}
      <FlatList
        data={items}
        keyExtractor={(k) => k.id}
        renderItem={({ item }) => <CheckinRow k={item} onPress={() => router.push({ pathname: "/checkin/[id]", params: { id: item.id } })} />}
        ItemSeparatorComponent={Separator}
        onEndReachedThreshold={0.5}
        onEndReached={() => { if (next && !loading) load(next); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListEmptyComponent={loading ? undefined : <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>{q ? "Nothing matches." : "No check-ins yet. Check in from the next tab."}</Text>}
        ListFooterComponent={loading && !refreshing ? <ActivityIndicator style={{ margin: 16 }} color={c.skyInk} /> : items.some((k) => k.source === "foursquare") ? <PoweredByFoursquare /> : undefined}
      />
    </View>
  );
}
