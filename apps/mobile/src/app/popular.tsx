/** What's popular (GET /popular): this week, month or year, with everyone (distinct explorers) or for you. */
import { useEffect, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { qs, useApi } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Chip, Separator, Sources } from "@/components/ui";

type Row = { id: string; name: string; category: string | null; city: string | null; n: number };
const PERIODS: ["week" | "month" | "year", string][] = [["week", "This week"], ["month", "This month"], ["year", "This year"]];

export default function Popular() {
  const { c } = useTheme();
  const api = useApi();
  const [period, setPeriod] = useState<"week" | "month" | "year">("week"), [scope, setScope] = useState<"community" | "me">("community");
  const [rows, setRows] = useState<Row[] | null>(null), [error, setError] = useState<string | null>(null);
  useEffect(() => { setRows(null); api<{ places: Row[] }>("GET", `/popular${qs({ period, scope, limit: 100 })}`).then((r) => setRows(r.places)).catch((e) => setError(e.message)); }, [api, period, scope]);
  return (
    <FlatList data={rows ?? []} keyExtractor={(r) => r.id} ItemSeparatorComponent={Separator}
      ListHeaderComponent={<View style={{ padding: 12, gap: 8 }}>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{PERIODS.map(([k, l]) => <Chip key={k} label={l} on={period === k} onPress={() => setPeriod(k)} />)}</View>
        <View style={{ flexDirection: "row", gap: 8 }}><Chip label="Everyone" on={scope === "community"} onPress={() => setScope("community")} /><Chip label="You" on={scope === "me"} onPress={() => setScope("me")} /></View>
        {error ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{error}</Text> : null}
      </View>}
      renderItem={({ item, index }) => (
        <View style={{ flexDirection: "row", gap: 10, padding: 14, backgroundColor: c.paper }}>
          <Text style={{ width: 28, textAlign: "right", color: c.muted }}>{index + 1}.</Text>
          <View style={{ flex: 1 }}><Text style={{ color: c.ink, fontWeight: "600" }}>{item.name}</Text><Text style={{ color: c.muted, fontSize: 13 }}>{[item.category, item.city].filter(Boolean).join(" · ")}</Text></View>
          <Text style={{ color: c.muted }}>{item.n.toLocaleString()}</Text>
        </View>)}
      ListEmptyComponent={rows ? <Text style={{ padding: 24, textAlign: "center", color: c.muted }}>{scope === "me" ? "No check-ins in this period." : "Not enough explorers have checked in yet."}</Text> : undefined}
      ListFooterComponent={<Sources>{scope === "me" ? "Your own check-ins, with home left out as you chose." : "Counted by different explorers, at least 3 a place, from members who share their activity."}</Sources>} />
  );
}
