<img src="assets/banner-mobile.svg" alt="The phone app: Sign in, check in and look back, on iPhone and Android, through the public API." width="100%" />

How the iPhone and Android app in [`apps/mobile/`](../apps/mobile/README.md) is built and changed. Building and shipping it to
the stores is an operational how-to:
[Releasing the phone app](../ops/docs/release-mobile.md).

## What it is

An [Expo](https://expo.dev) app (React Native, Expo Router, TypeScript) that is an ordinary client of the public API:
it has no private endpoints and no keys of its own beyond a public OAuth client id, so everything it does, any app
can do. It's a public client: OAuth 2.1 with PKCE in the system browser, no client secret.

| Screen | File | API |
|---|---|---|
| Sign in | `src/app/sign-in.tsx` | `/oauth/authorize`, `/api/oauth/token`, `/api/oauth/revoke` |
| Map (home): where you are, with layers you switch on: been, to visit, saved, rated, nearby, live, busy areas and circles; tap a place; Check in sits on the map | `src/app/(tabs)/index.tsx` | `GET /map?bbox=&layers=` |
| Atlas: your totals, top 10 countries by days, latest trips and check-ins, kept current; links to haunts and what's popular | `src/app/(tabs)/atlas.tsx` | `GET /stats`, `GET /stats/countries`, `GET /trips`, `GET /checkins?limit=5` |
| Timeline: search, Made here / Foursquare / this year, pull to refresh, more as you scroll, new ones appear while open | `src/app/(tabs)/checkins.tsx` | `GET /checkins?q=&source=&from=&before=` |
| Social: your circles' check-ins in full, public members' at city level | `src/app/(tabs)/feed.tsx` | `GET /feed` |
| Check in: your position, places near it, a note, or a new place (opens from the map or the atlas) | `src/app/check-in.tsx` | `GET /checkins/places`, `POST /checkins` |
| What's popular: this week, month or year, with everyone or for you | `src/app/popular.tsx` | `GET /popular?period=&scope=` |
| Your haunts: the places you go back to, and when | `src/app/haunts.tsx` | `GET /haunts` |
| Trips: every trip, newest first, a hundred at a time; a trip's check-ins in order | `src/app/trips/` | `GET /trips`, `GET /checkins?from=&to=` |
| Lists: saved, liked, yours and followed; a list's places, each opening in Maps | `src/app/lists/` | `GET /lists`, `GET /lists/{id}` |
| A check-in: edit the note or remove one made here | `src/app/checkin/[id].tsx` | `GET`, `PATCH`, `DELETE /checkins/{id}` |
| Account: who you are, what the app may do, appearance (follow the device, Daylight, Night watch), sign out | `src/app/(tabs)/account.tsx` | `GET /me` |

## How it's put together

- **Routes are files** under `src/app/` (Expo Router); `_layout.tsx` guards them: signed out, only the sign-in
  screen is reachable (`Stack.Protected`).
- **Sign-in** (`src/lib/auth.tsx`): `expo-auth-session` with PKCE; tokens in the keychain or keystore
  (`expo-secure-store`); the access token (an hour) is refreshed a minute early, one refresh at a time, because the
  refresh token rotates and a second use ends the grant; signing out revokes it.
- **The API** (`src/lib/api.ts`): the bearer token, an `Idempotency-Key` on POST, retries for 429 and 5xx (not PATCH),
  problem details as errors; a 401 signs out. It follows the same rules as the [client libraries](sdks.md).
- **Config** (`src/lib/config.ts`): the site's address and the client id come from the environment
  (`EXPO_PUBLIC_IA_ORIGIN`, `EXPO_PUBLIC_IA_CLIENT_ID` in `apps/mobile/.env`), never the code. The app asks for `checkins`, `checkin`, `places`, `stats`, `trips` and `lists`; a member can untick
  any, and the atlas says what's missing.
- **Theme** (`src/lib/theme.tsx`): the brand's Daylight and Night watch, from `src/lib/palette.json`, a copy of the
  site's tokens that a site test (`brand-tokens`) keeps identical. The member follows the device or pins one; the
  choice stays on the phone. Colours always come from the theme, never a hex in a screen.
- **Live updates** (`src/lib/live.ts`): a screen reloads when it comes into view, when the app returns to the
  foreground, and once a minute while open. Nothing runs in the background.
- **Icons and splash** are drawn from the brand mark (`apps/site/web/public/favicon.svg`) on navy.
- **The map** is MapLibre (`@maplibre/maplibre-react-native`) on OpenFreeMap tiles, with layers from `GET /map`. It
  has native code, so it needs a development build, not Expo Go.
- **Location** is asked for only while the app is open (`expo-location`, when-in-use); nothing runs in the background.
- **Foursquare's credit** sits on the screens that show its place data, as its terms require.
- **The redirect URI** is `com.internetadventurer.app:/oauth` (RFC 8252's reverse-domain form); the server also accepts
  `exp://` on the local network for Expo Go while developing ([API › Credentials](api.md#credentials)).

## Running it

```sh
cp apps/mobile/.env.example apps/mobile/.env     # set EXPO_PUBLIC_IA_CLIENT_ID: an app from /platform/dashboard with the redirect URI above
mise run mobile                        # the Expo dev server (packages come from the workspace install): open it in a development build (the map needs one), or press i / a
```

Against your local site instead of production, set `EXPO_PUBLIC_IA_ORIGIN` to your machine's address on the local
network (the phone can't reach `localhost`), and register the `exp://…/--/oauth` redirect the dev server prints.

## Checking a change

```sh
cd apps/mobile
pnpm exec tsc --noEmit                 # types
pnpm exec expo export --platform ios   # bundles without a device or simulator
pnpm dlx expo-doctor                   # dependency and config problems (not a dependency, so dlx fetches it)
```

`ios/` and `android/` are generated (continuous native generation): configure native behaviour in `app.json` and its
plugins, never in those folders. Adding a library with native code needs a development build
(`npx expo run:ios`, or `eas build --profile development`) instead of Expo Go. Expo moves fast: check the docs for the
SDK in `apps/mobile/package.json` before changing an Expo API ([`apps/mobile/AGENTS.md`](../apps/mobile/AGENTS.md)).

Read next: [The API and developer platform](api.md) · [Client libraries](sdks.md) · [Releasing the phone app](../ops/docs/release-mobile.md)
