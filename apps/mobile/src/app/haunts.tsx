/** Your haunts (GET /haunts): the places you return to most and when you usually go, with home left out as you chose. */
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useApi } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Card, Heading, Sources } from "@/components/ui";

type H = { checkins: number; total_places: number; places: { id: string; name: string; category: string | null; city: string | null; visits: number; share: number; pattern: string | null }[];
  kinds: { category: string; n: number }[]; cities: { city: string; months: number }[] };

export default function Haunts() {
  const { c } = useTheme();
  const api = useApi();
  const [h, setH] = useState<H | null>(null), [error, setError] = useState<string | null>(null);
  useEffect(() => { api<H>("GET", "/haunts?limit=20").then(setH).catch((e) => setError(e.message)); }, [api]);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Heading eyebrow="Your haunts">Where you keep going back</Heading>
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{error}</Text> : null}
      {h ? <Text style={{ color: c.muted }}>{h.checkins.toLocaleString()} check-ins at {h.total_places.toLocaleString()} places.</Text> : null}
      {h?.places.length ? <Card>{h.places.map((p, i) => (
        <View key={p.id} style={{ flexDirection: "row", gap: 10 }}>
          <Text style={{ width: 24, textAlign: "right", color: c.muted }}>{i + 1}.</Text>
          <View style={{ flex: 1 }}><Text style={{ color: c.ink, fontWeight: "600" }}>{p.name}</Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>{[p.category, p.city, p.pattern].filter(Boolean).join(" · ")}</Text></View>
          <Text style={{ color: c.ink, fontWeight: "700" }}>{p.visits}</Text>
        </View>))}</Card> : null}
      {h?.kinds.length ? <Card><Heading>Your kinds of place</Heading>{h.kinds.map((k) => <Text key={k.category} style={{ color: c.ink }}>{k.category} · {k.n}</Text>)}</Card> : null}
      {h?.cities.length ? <Card><Heading>Your regular cities</Heading>{h.cities.map((k) => <Text key={k.city} style={{ color: c.ink }}>{k.city} · {k.months} months</Text>)}</Card> : null}
      <Sources>From your own check-ins, with what you keep private near home left out (Privacy Center on the web).</Sources>
    </ScrollView>
  );
}
