/**
 * Where the app talks to, and who it is. The client id is public (a native app has no secret; PKCE protects the
 * sign-in), but it still comes from the environment, never the code: set EXPO_PUBLIC_IA_CLIENT_ID in mobile/.env
 * (see .env.example) to the client id of the app registered at /platform/dashboard.
 */
import Constants from "expo-constants";

export const ORIGIN: string = process.env.EXPO_PUBLIC_IA_ORIGIN ?? (Constants.expoConfig?.extra?.origin as string) ?? "https://internetadventurer.com";
export const API = `${ORIGIN}/api/external/v1`;
export const CLIENT_ID = process.env.EXPO_PUBLIC_IA_CLIENT_ID ?? "";
/** What the app asks for on the consent screen; the member can untick any of them. */
export const SCOPES = ["checkins", "checkin", "places"];

export const DISCOVERY = {
  authorizationEndpoint: `${ORIGIN}/oauth/authorize`,
  tokenEndpoint: `${ORIGIN}/api/oauth/token`,
  revocationEndpoint: `${ORIGIN}/api/oauth/revoke`,
};

/** The brand: vivid explorer. */
export const C = {
  primary: "#5B4BFF", primaryDark: "#9C90FF", night: "#0E0B24", violet: "#C04BFF", coral: "#FF6A4D",
  ok: "#0E9F6E", bad: "#E5484D", ink: "#141225", muted: "#6B6880", line: "#E7E5F0", card: "#FFFFFF", paper: "#F7F6FB",
};
