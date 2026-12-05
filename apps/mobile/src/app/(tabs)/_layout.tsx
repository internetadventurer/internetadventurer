/** The four tabs: your atlas, your check-ins, check in, and your account. */
import { Tabs } from "expo-router";
import { Text, type ColorValue } from "react-native";
import { useTheme } from "@/lib/theme";

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: c.skyInk, tabBarInactiveTintColor: c.muted, tabBarStyle: { backgroundColor: c.paper, borderTopColor: c.line },
      headerStyle: { backgroundColor: c.paper }, headerTintColor: c.ink, headerTitleStyle: { fontWeight: "700", color: c.ink }, sceneStyle: { backgroundColor: c.surface },
    }}>
      <Tabs.Screen name="index" options={{ title: "Atlas", tabBarIcon: icon("◍") }} />
      <Tabs.Screen name="checkins" options={{ title: "Check-ins", tabBarIcon: icon("☰") }} />
      <Tabs.Screen name="check-in" options={{ title: "Check in", tabBarIcon: icon("◉") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("◎") }} />
    </Tabs>
  );
}
