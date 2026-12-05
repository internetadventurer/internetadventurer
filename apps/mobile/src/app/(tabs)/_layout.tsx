/** The tabs: the map (home), your atlas, your timeline, the social timeline, and your account. Check in sits on the map. */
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
      <Tabs.Screen name="index" options={{ title: "Map", headerShown: false, tabBarIcon: icon("◉") }} />
      <Tabs.Screen name="atlas" options={{ title: "Atlas", tabBarIcon: icon("◍") }} />
      <Tabs.Screen name="checkins" options={{ title: "Timeline", tabBarIcon: icon("☰") }} />
      <Tabs.Screen name="feed" options={{ title: "Social", tabBarIcon: icon("◎") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("☺") }} />
    </Tabs>
  );
}
