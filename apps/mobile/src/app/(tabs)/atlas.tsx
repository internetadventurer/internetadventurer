/**
 * Your atlas, the app's home: your totals (GET /stats), your top 10 countries by days (GET /stats/countries), your
 * latest trips (GET /trips) and latest check-ins, kept current while you look; your trips and lists open in the app.
 */
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ApiError, useApi, type Checkin } from "@/lib/api";
import { ORIGIN } from "@/lib/config";
import { useLive } from "@/lib/live";
import { useTheme } from "@/lib/theme";
import { Button, Card, CheckinRow, Heading, PoweredByFoursquare, Separator, Sources, Stat } from "@/components/ui";

type Stats = { countries: number; regions: number; continents: number; cities: number; checkins: number; places: number; trips: number };
type Country = { cc: string; country: string; days: number; years: number };
type Trip = { id: string; name: string; start: string; end: string; days: number; countries: string[] };
type Atlas = { stats: Stats | null; countries: Country[]; trips: Trip[]; latest: Checkin[] };

const TOP = 10;

export default function AtlasHome() {
  const { c } = useTheme();
  const api = useApi();
  const router = useRouter();
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    // a grant from before the atlas lacks stats and trips: show what it has and say how to add the rest
    const soft = <T,>(p: Promise<T>, empty: T) => p.catch((e) => { if (e instanceof ApiError && e.status === 403) { setMissing(true); return empty; } throw e; });
    try {
      const [s, k, t, l] = await Promise.all([
        soft(api<{ stats: Stats }>("GET", "/stats"), { stats: null as unknown as Stats }),
        soft(api<{ countries: Country[] }>("GET", "/stats/countries"), { countries: [] }),
        soft(api<{ trips: Trip[] }>("GET", "/trips"), { trips: [] }),
        api<{ checkins: Checkin[] }>("GET", "/checkins?limit=5"),
      ]);
      setAtlas({ stats: s.stats ?? null, countries: [...k.countries].sort((a, b) => b.days - a.days).slice(0, TOP),
        trips: [...t.trips].sort((a, b) => b.start.localeCompare(a.start)).slice(0, TOP), latest: l.checkins });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setRefreshing(false); }
  }, [api]);
  useLive(load);

  const s = atlas?.stats;
  const most = atlas?.countries[0]?.days ?? 1;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />} testID="atlas">
      <Heading eyebrow="Your atlas">Everywhere you've been</Heading>
      {error ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{error}</Text> : null}
      {missing ? <Text style={{ color: c.muted }}>This app can't see your totals or trips yet. Sign out and in again, and allow stats and trips.</Text> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Stat label="Countries" value={s?.countries} />
        <Stat label="Cities" value={s?.cities} />
        <Stat label="Places" value={s?.places} />
        <Stat label="Check-ins" value={s?.checkins} />
        <Stat label="Trips" value={s?.trips} />
        <Stat label="Continents" value={s?.continents} />
      </View>

      <Button label="Check in" onPress={() => router.push("/check-in")} testID="atlas-check-in" />

      {atlas?.countries.length ? (
        <Card testID="atlas-countries">
          <Heading>Your top {Math.min(TOP, atlas.countries.length)} countries</Heading>
          {atlas.countries.map((k, i) => (
            <View key={k.cc} style={{ gap: 4 }} accessible accessibilityLabel={`${i + 1}. ${k.country}: ${k.days} days`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: c.ink, fontWeight: "600" }}>{i + 1}. {k.country}</Text>
                <Text style={{ color: c.muted, fontVariant: ["tabular-nums"] }}>{k.days.toLocaleString()} days</Text>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surface }}>
                <View style={{ width: `${Math.max(4, (k.days / most) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: c.chart1 }} />
              </View>
            </View>
          ))}
          <Link label="Every country, year by year, on the web" url={`${ORIGIN}/days-per-country`} />
        </Card>
      ) : null}

      {atlas?.trips.length ? (
        <Card testID="atlas-trips">
          <Heading>Your latest trips</Heading>
          {atlas.trips.map((t) => (
            <Pressable key={t.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/trips/[id]", params: { id: t.id, name: t.name, start: t.start, end: t.end } })}>
              <Text style={{ color: c.ink, fontWeight: "600" }}>{t.name}</Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>{t.start}{t.end !== t.start ? ` to ${t.end}` : ""} · {t.days} {t.days === 1 ? "day" : "days"}</Text>
            </Pressable>
          ))}
          <InApp label="Every trip" onPress={() => router.push("/trips")} />
        </Card>
      ) : null}

      {atlas?.latest.length ? (
        <Card style={{ padding: 0, gap: 0, overflow: "hidden" }} testID="atlas-latest">
          <View style={{ padding: 16, paddingBottom: 8 }}><Heading>Latest check-ins</Heading></View>
          {atlas.latest.map((k, i) => (
            <View key={k.id}>{i ? <Separator /> : null}<CheckinRow k={k} onPress={() => router.push({ pathname: "/checkin/[id]", params: { id: k.id } })} /></View>
          ))}
        </Card>
      ) : atlas && !atlas.stats?.checkins ? <Text style={{ color: c.muted }}>No check-ins yet. Check in, or bring your history in on the web.</Text> : null}

      <Card testID="atlas-more"><Heading>Patterns and what's popular</Heading><Text style={{ color: c.muted }}>The places you keep going back to, and what everyone's been to lately.</Text>
        <InApp label="Your haunts" onPress={() => router.push("/haunts")} />
        <InApp label="What's popular" onPress={() => router.push("/popular")} /></Card>

      <Card testID="atlas-lists"><Heading>Your lists</Heading><Text style={{ color: c.muted }}>Saved and liked places, and the lists you made or follow.</Text>
        <InApp label="Open your lists" onPress={() => router.push("/lists")} /></Card>

      {atlas?.latest.some((k) => k.source === "foursquare") ? <PoweredByFoursquare /> : null}
      <Sources>From your own check-ins and trips. Countries count a day once, wherever you were that day.</Sources>
    </ScrollView>
  );
}

function InApp(props: { label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={props.onPress} style={{ paddingTop: 4, minHeight: 32, justifyContent: "center" }}>
      <Text style={{ color: c.skyInk, fontWeight: "600" }}>{props.label} →</Text>
    </Pressable>
  );
}

function Link(props: { label: string; url: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="link" onPress={() => Linking.openURL(props.url)} style={{ paddingTop: 4, minHeight: 32, justifyContent: "center" }}>
      <Text style={{ color: c.skyInk, fontWeight: "600" }}>{props.label} →</Text>
    </Pressable>
  );
}
