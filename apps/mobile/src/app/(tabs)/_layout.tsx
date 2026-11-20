/** The three tabs: your check-ins, check in, and your account. */
import { Tabs } from "expo-router";
import { Text, type ColorValue } from "react-native";
import { C } from "@/lib/config";

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: C.primary, headerTitleStyle: { fontWeight: "700" } }}>
      <Tabs.Screen name="index" options={{ title: "Check-ins", tabBarIcon: icon("☰") }} />
      <Tabs.Screen name="check-in" options={{ title: "Check in", tabBarIcon: icon("◉") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("◎") }} />
    </Tabs>
  );
}
