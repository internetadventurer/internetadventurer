/**
 * The root: sign-in state for every screen, and the stack. Signed out, only the sign-in screen is reachable; signed
 * in, the tabs (check-ins, check in, account) and a check-in's own screen.
 */
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { AuthProvider, useAuth } from "@/lib/auth";
import { C } from "@/lib/config";

function Root() {
  const { ready, signedIn } = useAuth();
  if (!ready) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.night }}><ActivityIndicator color="#fff" /></View>;
  return (
    <Stack screenOptions={{ headerTintColor: C.primary, headerTitleStyle: { fontWeight: "700" } }}>
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="checkin/[id]" options={{ title: "Check-in" }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  return <AuthProvider><StatusBar style="auto" /><Root /></AuthProvider>;
}
