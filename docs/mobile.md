<img src="assets/banner-mobile.svg" alt="The phone app: Sign in, check in and look back, on iPhone and Android, through the public API." width="100%" />

How the iPhone and Android app in [`mobile/`](../mobile/README.md) is built and changed. Building and shipping it to
the stores is an operational how-to:
[Releasing the phone app](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-mobile.md).

## What it is

An [Expo](https://expo.dev) app (React Native, Expo Router, TypeScript) that is an ordinary client of the public API:
it has no private endpoints and no keys of its own beyond a public OAuth client id, so everything it does, any app
can do. It's a public client: OAuth 2.1 with PKCE in the system browser, no client secret.

| Screen | File | API |
|---|---|---|
| Sign in | `src/app/sign-in.tsx` | `/oauth/authorize`, `/api/oauth/token`, `/api/oauth/revoke` |
| Check-ins: search, Made here / Foursquare / this year, pull to refresh, more as you scroll | `src/app/(tabs)/index.tsx` | `GET /checkins?q=&source=&from=&before=` |
| Check in: your position, places near it, a note, or a new place | `src/app/(tabs)/check-in.tsx` | `GET /checkins/places`, `POST /checkins` |
| A check-in: edit the note or remove one made here | `src/app/checkin/[id].tsx` | `GET`, `PATCH`, `DELETE /checkins/{id}` |
| Account: who you are, what the app may do, sign out | `src/app/(tabs)/account.tsx` | `GET /me` |

## How it's put together

- **Routes are files** under `src/app/` (Expo Router); `_layout.tsx` guards them: signed out, only the sign-in
  screen is reachable (`Stack.Protected`).
- **Sign-in** (`src/lib/auth.tsx`): `expo-auth-session` with PKCE; tokens in the keychain or keystore
  (`expo-secure-store`); the access token (an hour) is refreshed a minute early, one refresh at a time, because the
  refresh token rotates and a second use ends the grant; signing out revokes it.
- **The API** (`src/lib/api.ts`): the bearer token, an `Idempotency-Key` on POST, retries for 429 and 5xx (not PATCH),
  problem details as errors; a 401 signs out. It follows the same rules as the [client libraries](sdks.md).
- **Config** (`src/lib/config.ts`): the site's address and the client id come from the environment
  (`EXPO_PUBLIC_IA_ORIGIN`, `EXPO_PUBLIC_IA_CLIENT_ID` in `mobile/.env`), never the code. The brand colours mirror
  the [design system](design-system.md).
- **Location** is asked for only while the app is open (`expo-location`, when-in-use); nothing runs in the background.
- **Foursquare's credit** sits on the screens that show its place data, as its terms require.
- **The redirect URI** is `com.internetadventurer.app:/oauth` (RFC 8252's reverse-domain form); the server also accepts
  `exp://` on the local network for Expo Go while developing ([API › Credentials](api.md#credentials)).

## Running it

```sh
cp mobile/.env.example mobile/.env     # set EXPO_PUBLIC_IA_CLIENT_ID: an app from /platform/dashboard with the redirect URI above
mise run mobile                        # npm install, then the Expo dev server: scan the QR code with Expo Go, or press i / a
```

Against your local site instead of production, set `EXPO_PUBLIC_IA_ORIGIN` to your machine's address on the local
network (the phone can't reach `localhost`), and register the `exp://…/--/oauth` redirect the dev server prints.

## Checking a change

```sh
cd mobile
npx tsc --noEmit                       # types
npx expo export --platform ios         # bundles without a device or simulator
npx expo-doctor                        # dependency and config problems
```

`ios/` and `android/` are generated (continuous native generation): configure native behaviour in `app.json` and its
plugins, never in those folders. Adding a library with native code needs a development build
(`npx expo run:ios`, or `eas build --profile development`) instead of Expo Go. Expo moves fast: check the docs for the
SDK in `mobile/package.json` before changing an Expo API ([`mobile/AGENTS.md`](../mobile/AGENTS.md)).

Read next: [The API and developer platform](api.md) · [Client libraries](sdks.md) · [Releasing the phone app](https://github.com/dustinwhittle/internetadventurer-operations/blob/main/ia/docs/release-mobile.md)
