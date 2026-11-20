/** Sign in with your Internet Adventurer account, in the system browser; the app sees only what you allow. */
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth";
import { C } from "@/lib/config";

export default function SignIn() {
  const { signIn, error, configured } = useAuth();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.night }}>
      <View style={{ flex: 1, padding: 28, justifyContent: "flex-end", gap: 16 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {[C.primary, C.violet, C.coral].map((c) => <View key={c} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c }} />)}
        </View>
        <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 40, fontWeight: "800", letterSpacing: -1 }}>Internet{"\n"}Adventurer</Text>
        <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 16, lineHeight: 23 }}>
          Check in where you are and look back at everywhere you've been. You choose what this app may see on the next screen.
        </Text>
        {!configured ? <Text style={{ color: C.coral }}>This build has no client id: set EXPO_PUBLIC_IA_CLIENT_ID in mobile/.env.</Text> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: C.coral }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={!configured} onPress={signIn} testID="sign-in"
          style={({ pressed }) => ({ backgroundColor: "#fff", borderRadius: 999, paddingVertical: 16, alignItems: "center", opacity: pressed || !configured ? 0.7 : 1 })}>
          <Text style={{ color: C.night, fontSize: 17, fontWeight: "700" }}>Sign in</Text>
        </Pressable>
        <Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, textAlign: "center" }}>No account? Sign up at internetadventurer.com</Text>
      </View>
    </SafeAreaView>
  );
}
