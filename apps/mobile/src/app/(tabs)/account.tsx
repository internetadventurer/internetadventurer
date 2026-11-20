/** Who you're signed in as and what this app may do (GET /me), and signing out (the grant is revoked). */
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { C, ORIGIN } from "@/lib/config";
import { Button } from "@/components/ui";

type Me = { handle: string; name: string; scopes: string[]; precision: string };

export default function Account() {
  const api = useApi();
  const { signOut } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { api<Me>("GET", "/me").then(setMe).catch(() => null); }, [api]);
  return (
    <View style={{ flex: 1, padding: 16, gap: 14, backgroundColor: C.paper }}>
      <View style={{ backgroundColor: C.card, borderRadius: 20, padding: 18, gap: 4 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: C.ink }}>{me?.name ?? "…"}</Text>
        <Text style={{ color: C.muted }}>@{me?.handle ?? ""}</Text>
        <Text style={{ color: C.muted, marginTop: 8 }}>This app may: {me?.scopes.join(", ") ?? "…"} · {me?.precision === "city" ? "cities only" : "exact places"}</Text>
      </View>
      <Button tone="plain" label="Your map, trips and more on the web" onPress={() => Linking.openURL(ORIGIN)} />
      <Button tone="plain" label="Connected apps and privacy" onPress={() => Linking.openURL(`${ORIGIN}/account#connected-apps`)} />
      <Button label="Sign out" onPress={signOut} testID="sign-out" />
    </View>
  );
}
