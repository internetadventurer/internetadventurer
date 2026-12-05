/** Sign in with your Internet Adventurer account, in the system browser; the app sees only what you allow. */
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { LIGHT, useTheme } from "@/lib/theme";

export default function SignIn() {
  const { signIn, error, configured } = useAuth();
  const { c } = useTheme();
  // the navy band reads the same in both themes, as on the web; its text is on-navy, its alerts a soft beacon
  const alert = LIGHT.beaconSoft;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.navy }}>
      <View style={{ flex: 1, padding: 28, justifyContent: "flex-end", gap: 16 }}>
        <View style={{ flexDirection: "row", gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[c.sky, c.beacon, LIGHT.seaSoft].map((x) => <View key={x} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: x }} />)}
        </View>
        <Text accessibilityRole="header" style={{ color: c.onNavy, fontSize: 40, fontWeight: "800", letterSpacing: -1 }}>Internet{"\n"}Adventurer</Text>
        <Text style={{ color: c.onNavy, opacity: 0.85, fontSize: 16, lineHeight: 23 }}>
          Check in where you are and look back at everywhere you've been. You choose what this app may see on the next screen.
        </Text>
        {!configured ? <Text style={{ color: alert }}>This build has no client id: set EXPO_PUBLIC_IA_CLIENT_ID in mobile/.env.</Text> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: alert }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={!configured} onPress={signIn} testID="sign-in"
          style={({ pressed }) => ({ backgroundColor: c.onNavy, borderRadius: 999, paddingVertical: 16, alignItems: "center", opacity: pressed || !configured ? 0.7 : 1 })}>
          <Text style={{ color: LIGHT.navy, fontSize: 17, fontWeight: "700" }}>Sign in</Text>
        </Pressable>
        <Text style={{ color: c.onNavy, opacity: 0.75, fontSize: 12, textAlign: "center" }}>No account? Sign up at internetadventurer.com</Text>
      </View>
    </SafeAreaView>
  );
}
