/**
 * Where the app talks to, and who it is. The client id is public (a native app has no secret; PKCE protects the
 * sign-in), but it still comes from the environment, never the code: set EXPO_PUBLIC_IA_CLIENT_ID in mobile/.env
 * (see .env.example) to the client id of the app registered at /platform/dashboard.
 */
import Constants from "expo-constants";

export const ORIGIN: string = process.env.EXPO_PUBLIC_IA_ORIGIN ?? (Constants.expoConfig?.extra?.origin as string) ?? "https://internetadventurer.com";
export const API = `${ORIGIN}/api/external/v1`;
export const CLIENT_ID = process.env.EXPO_PUBLIC_IA_CLIENT_ID ?? "";
/** What the app asks for on the consent screen; the member can untick any of them. Stats, trips and lists feed the atlas; circles, the social timeline. */
export const SCOPES = ["checkins", "checkin", "places", "stats", "trips", "lists", "circles"];

export const DISCOVERY = {
  authorizationEndpoint: `${ORIGIN}/oauth/authorize`,
  tokenEndpoint: `${ORIGIN}/api/oauth/token`,
  revocationEndpoint: `${ORIGIN}/api/oauth/revoke`,
};
