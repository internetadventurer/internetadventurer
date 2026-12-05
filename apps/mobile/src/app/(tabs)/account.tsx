/**
 * Who you're signed in as and what this app may do (GET /me), how the app looks (follow the device, Daylight or
 * Night watch, kept on this phone), and signing out (the grant is revoked).
 */
import { useEffect, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ORIGIN } from "@/lib/config";
import { useTheme, type Mode } from "@/lib/theme";
import { Button, Card, Chip, Heading, Sources } from "@/components/ui";

type Me = { handle: string; name: string; scopes: string[]; precision: string };
const MODES: [Mode, string][] = [["system", "Follow the device"], ["light", "Daylight"], ["dark", "Night watch"]];

export default function Account() {
  const { c, mode, setMode } = useTheme();
  const api = useApi();
  const { signOut } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { api<Me>("GET", "/me").then(setMe).catch(() => null); }, [api]);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Card>
        <Text style={{ fontSize: 22, fontWeight: "800", color: c.ink }}>{me?.name ?? "…"}</Text>
        <Text style={{ color: c.muted }}>@{me?.handle ?? ""}</Text>
        <Text style={{ color: c.muted, marginTop: 8 }}>This app may: {me?.scopes.join(", ") ?? "…"} · {me?.precision === "city" ? "cities only" : "exact places"}</Text>
      </Card>
      <Card testID="appearance">
        <Heading>Appearance</Heading>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {MODES.map(([m, label]) => <Chip key={m} label={label} on={mode === m} onPress={() => setMode(m)} />)}
        </View>
      </Card>
      <Button tone="plain" label="Your map, trips and more on the web" onPress={() => Linking.openURL(ORIGIN)} />
      <Button tone="plain" label="Connected apps and privacy" onPress={() => Linking.openURL(`${ORIGIN}/account#connected-apps`)} />
      <Button label="Sign out" onPress={signOut} testID="sign-out" />
      <Sources>Your name and this app's permissions come from your account. The appearance is kept on this phone.</Sources>
    </ScrollView>
  );
}
