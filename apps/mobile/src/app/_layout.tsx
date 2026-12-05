/**
 * The root: the theme and sign-in state for every screen, and the stack. Signed out, only the sign-in screen is
 * reachable; signed in, the tabs (atlas, check-ins, check in, account) and a check-in's own screen.
 */
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, View } from "react-native";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ThemeProvider, useTheme } from "@/lib/theme";

function Root() {
  const { ready, signedIn } = useAuth();
  const { c, dark } = useTheme();
  if (!ready) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.navy }}><ActivityIndicator color={c.onNavy} /></View>;
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerTintColor: c.ink, headerStyle: { backgroundColor: c.paper }, headerTitleStyle: { fontWeight: "700", color: c.ink }, contentStyle: { backgroundColor: c.surface } }}>
        <Stack.Protected guard={!signedIn} redirectTo="/">
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn} redirectTo="/sign-in">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="checkin/[id]" options={{ title: "Check-in" }} />
          <Stack.Screen name="check-in" options={{ title: "Check in", presentation: "modal" }} />
          <Stack.Screen name="popular" options={{ title: "What's popular" }} />
          <Stack.Screen name="haunts" options={{ title: "Your haunts" }} />
          <Stack.Screen name="trips/index" options={{ title: "Trips" }} />
          <Stack.Screen name="trips/[id]" options={{ title: "Trip" }} />
          <Stack.Screen name="lists/index" options={{ title: "Lists" }} />
          <Stack.Screen name="lists/[id]" options={{ title: "List" }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function Layout() {
  return <ThemeProvider><AuthProvider><Root /></AuthProvider></ThemeProvider>;
}
