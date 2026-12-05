/**
 * @purpose The brand's two themes (Daylight and Night watch) for every screen, and the member's choice between them.
 * @why One place reads the palette (a checked copy of the site's tokens) and the device's setting, so every screen
 *   changes together. The choice is kept on the phone: follow the device, or pin light or dark, as on the web.
 */
import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import palette from "./palette.json";

export type Mode = "system" | "light" | "dark";
export type Colors = {
  paper: string; surface: string; line: string; ink: string; muted: string; action: string; onAction: string;
  sky: string; skyInk: string; skySoft: string; seaInk: string; seaSoft: string; beacon: string; beaconInk: string; beaconSoft: string;
  navy: string; onNavy: string; danger: string; focus: string; fieldBorder: string; chart1: string; chart2: string; chart3: string;
};

const camel = (k: string) => k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
const pick = (i: 0 | 1) => Object.fromEntries(Object.entries(palette).filter(([k]) => !k.startsWith("@") && k !== "version")
  .map(([k, v]) => [camel(k), (v as string[])[i]])) as Colors;
export const LIGHT = pick(0), DARK = pick(1);

type Theme = { c: Colors; dark: boolean; mode: Mode; setMode: (m: Mode) => void };
const Ctx = createContext<Theme>({ c: LIGHT, dark: false, mode: "system", setMode: () => {} });
const KEY = "theme";

export function ThemeProvider(props: { children: ReactNode }) {
  const device = useColorScheme();
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => { SecureStore.getItemAsync(KEY).then((m) => { if (m === "light" || m === "dark") setMode(m); }).catch(() => {}); }, []);
  const value = useMemo<Theme>(() => {
    const dark = mode === "dark" || (mode === "system" && device === "dark");
    return { c: dark ? DARK : LIGHT, dark, mode, setMode: (m) => { setMode(m); SecureStore.setItemAsync(KEY, m).catch(() => {}); } };
  }, [mode, device]);
  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
