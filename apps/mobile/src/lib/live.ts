/**
 * @purpose Keeps a screen current: it reloads when the screen comes into view, when the app returns to the
 *   foreground, and once a minute while it stays open.
 * @why The web home updates as check-ins arrive; on the phone the same effect comes from refreshing at the moments a
 *   member looks, without a background connection that would cost battery.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

export function useLive(load: () => void, everyMs = 60_000) {
  const latest = useRef(load);
  useEffect(() => { latest.current = load; }, [load]);
  useFocusEffect(useCallback(() => {
    latest.current();
    const timer = setInterval(() => latest.current(), everyMs);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") latest.current(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [everyMs]));
}
