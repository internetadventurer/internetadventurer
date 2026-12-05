/**
 * The app opens here: a map of where you are (MapLibre, the website's open basemap), with switchable layers (places
 * you've been, saved, still to visit and rated; what's good nearby; busy areas and live activity; your circles) and a
 * check-in button over it. Layers come from GET /map for what's on screen, through your privacy view near home.
 */
import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from "@maplibre/maplibre-react-native";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { qs, useApi } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import { Button } from "@/components/ui";

type Key = "visited" | "todo" | "saved" | "rated" | "discover" | "activity" | "circles" | "live";
const LAYERS: [Key, string][] = [["visited", "Been"], ["todo", "To visit"], ["saved", "Saved"], ["rated", "Rated"], ["discover", "Nearby"], ["live", "Live"], ["activity", "Busy areas"], ["circles", "Circles"]];
type Pt = { id?: string; name?: string | null; category?: string | null; lat: number; lng: number; n?: number; rating?: number | null };
type Picked = { name: string; detail: string };
const STYLE = "https://tiles.openfreemap.org/styles/positron";
const fc = (pts: Pt[] = []): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features: pts.map((p) => ({ type: "Feature",
  geometry: { type: "Point", coordinates: [p.lng, p.lat] }, properties: { name: p.name ?? "", category: p.category ?? "", n: p.n ?? 1, rating: p.rating ?? 0 } })) });

export default function MapHome() {
  const { c } = useTheme();
  const api = useApi();
  const router = useRouter();
  const camera = useRef<CameraRef>(null);
  const [on, setOn] = useState<Set<Key>>(new Set(["visited", "todo", "discover", "live"]));
  const [data, setData] = useState<Record<string, Pt[]>>({});
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null), [error, setError] = useState<string | null>(null);
  const [here, setHere] = useState<[number, number] | null>(null);

  // where you are, while the app is open (never in the background)
  const locate = useCallback(async () => {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) { setError("Allow location to centre the map on you."); return; }
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const at: [number, number] = [l.coords.longitude, l.coords.latitude];
    setHere(at); setError(null);
    camera.current?.flyTo({ center: at, zoom: 14, duration: 800 });
  }, []);
  useEffect(() => { locate(); }, [locate]);

  // the layers for what's on screen, a moment after the map stops moving
  useEffect(() => {
    if (!box) return;
    const t = setTimeout(() => {
      const layers = [...on].flatMap((k) => (k === "live" ? ["live", "hot"] : [k]));
      api<{ layers: Record<string, Pt[]> }>("GET", `/map${qs({ bbox: box.map((x) => x.toFixed(4)).join(","), layers: layers.join(",") })}`)
        .then((r) => { setData(r.layers); setError(null); })
        .catch((e) => setError(e.status === 403 ? "Sign out and in again to allow places, so the map can show yours." : e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [api, box, on]);

  const toggle = (k: Key) => setOn((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const pick = (layer: string) => (e: any) => {
    const f = e.nativeEvent?.features?.[0];
    if (!f) return;
    const p = f.properties ?? {};
    const detail = [p.category, layer === "hot" ? `${p.n} people in the last 3 hours` : layer === "discover" ? `${p.n} explorers have been` : layer === "visited" ? `${p.n} check-ins` : layer === "todo" ? "Saved, not visited yet" : ""].filter(Boolean).join(" · ");
    setPicked({ name: p.name || "A place", detail });
  };
  const show = (k: Key) => (on.has(k) ? "visible" : "none") as "visible" | "none";

  return (
    <View style={{ flex: 1 }} testID="map-home">
      <Map style={{ flex: 1 }} mapStyle={STYLE} attribution attributionPosition={{ bottom: 8, left: 8 }} logo={false} compass={false}
        onRegionDidChange={(e) => setBox(e.nativeEvent.bounds)} onPress={() => setPicked(null)}>
        <Camera ref={camera} initialViewState={{ center: [-30, 30], zoom: 1.6 }} />
        <GeoJSONSource id="activity" data={fc(data.activity)}>
          <Layer type="heatmap" id="activity" layout={{ visibility: show("activity") }} paint={{ "heatmap-radius": 40, "heatmap-opacity": 0.55,
            "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.4, c.skySoft, 1, c.skyInk] }} />
        </GeoJSONSource>
        <GeoJSONSource id="circles" data={fc(data.circles)}>
          <Layer type="heatmap" id="circles" layout={{ visibility: show("circles") }} paint={{ "heatmap-radius": 30, "heatmap-opacity": 0.5,
            "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", 0.4, c.beaconSoft, 1, c.beacon] }} />
        </GeoJSONSource>
        <GeoJSONSource id="live" data={fc(data.live)}>
          <Layer type="circle" id="live" layout={{ visibility: show("live") }} paint={{ "circle-color": c.beacon, "circle-opacity": 0.25, "circle-blur": 0.9,
            "circle-radius": ["interpolate", ["linear"], ["get", "n"], 3, 30, 20, 70] }} />
        </GeoJSONSource>
        <GeoJSONSource id="discover" data={fc(data.discover)} onPress={pick("discover")}>
          <Layer type="circle" id="discover" layout={{ visibility: show("discover") }} paint={{ "circle-color": c.navy, "circle-radius": 5, "circle-stroke-width": 1, "circle-stroke-color": c.paper }} />
        </GeoJSONSource>
        <GeoJSONSource id="rated" data={fc(data.rated)} onPress={pick("rated")}>
          <Layer type="circle" id="rated" layout={{ visibility: show("rated") }} paint={{ "circle-color": c.chart3, "circle-radius": 6, "circle-stroke-width": 1, "circle-stroke-color": c.paper }} />
        </GeoJSONSource>
        <GeoJSONSource id="saved" data={fc(data.saved)} onPress={pick("saved")}>
          <Layer type="circle" id="saved" layout={{ visibility: show("saved") }} paint={{ "circle-color": c.skyInk, "circle-radius": 6, "circle-stroke-width": 1.5, "circle-stroke-color": c.paper }} />
        </GeoJSONSource>
        <GeoJSONSource id="todo" data={fc(data.todo)} onPress={pick("todo")}>
          <Layer type="circle" id="todo" layout={{ visibility: show("todo") }} paint={{ "circle-color": c.paper, "circle-radius": 7, "circle-stroke-width": 2.5, "circle-stroke-color": c.skyInk }} />
        </GeoJSONSource>
        <GeoJSONSource id="visited" data={fc(data.visited)} onPress={pick("visited")}>
          <Layer type="circle" id="visited" layout={{ visibility: show("visited") }} paint={{ "circle-color": c.beacon, "circle-radius": 6, "circle-stroke-width": 1.5, "circle-stroke-color": c.beaconInk }} />
        </GeoJSONSource>
        <GeoJSONSource id="hot" data={fc(data.hot)} onPress={pick("hot")}>
          <Layer type="circle" id="hot" layout={{ visibility: show("live") }} paint={{ "circle-color": c.beacon, "circle-radius": 10, "circle-stroke-width": 2, "circle-stroke-color": c.beaconInk }} />
        </GeoJSONSource>
        <GeoJSONSource id="here" data={here ? { type: "Feature", geometry: { type: "Point", coordinates: here }, properties: {} } : fc()}>
          <Layer type="circle" id="here" paint={{ "circle-color": c.sky, "circle-radius": 8, "circle-stroke-width": 3, "circle-stroke-color": c.onNavy }} />
        </GeoJSONSource>
      </Map>

      <SafeAreaView edges={["top"]} style={{ position: "absolute", top: 0, left: 0, right: 0 }} pointerEvents="box-none">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 12 }} accessibilityLabel="Map layers">
          {LAYERS.map(([k, label]) => (
            <Pressable key={k} accessibilityRole="switch" accessibilityState={{ checked: on.has(k) }} onPress={() => toggle(k)}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: on.has(k) ? c.action : c.paper, borderWidth: 1, borderColor: c.line }}>
              <Text style={{ color: on.has(k) ? c.onAction : c.ink, fontWeight: "600", fontSize: 13 }}>{label}</Text>
            </Pressable>))}
        </ScrollView>
        {error ? <Text accessibilityRole="alert" style={{ marginHorizontal: 12, padding: 10, borderRadius: 12, backgroundColor: c.paper, color: c.danger }}>{error}</Text> : null}
      </SafeAreaView>

      <View style={{ position: "absolute", left: 12, right: 12, bottom: 16, gap: 10 }} pointerEvents="box-none">
        {picked ? (
          <View style={{ backgroundColor: c.paper, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: c.line }} accessibilityLiveRegion="polite">
            <Text style={{ fontSize: 16, fontWeight: "700", color: c.ink }}>{picked.name}</Text>
            {picked.detail ? <Text style={{ color: c.muted, marginTop: 2 }}>{picked.detail}</Text> : null}
          </View>) : null}
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Centre on me" onPress={locate}
            style={{ width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: c.paper, borderWidth: 1, borderColor: c.line }}>
            <Text style={{ fontSize: 20, color: c.ink }}>◎</Text>
          </Pressable>
          <Button label="Check in" onPress={() => router.push("/check-in")} style={{ flex: 1 }} testID="map-check-in" />
        </View>
      </View>
    </View>
  );
}
