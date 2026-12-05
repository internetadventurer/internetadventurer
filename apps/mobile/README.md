# Internet Adventurer for iOS and Android

An Expo (SDK 58, React Native, Expo Router) app on the public API: sign in, check in where you are, and look back at
your check-ins. It is an ordinary API client, so everything it does is open to any app (`docs/api.md`).

| Screen | What it does | API |
| --- | --- | --- |
| Sign in | OAuth 2.1 with PKCE in the system browser; tokens in the keychain/keystore, refreshed before they expire, revoked on sign-out | `/oauth/authorize`, `/api/oauth/token`, `/api/oauth/revoke` |
| Map (home) | Where you are, with layers you switch on (been, to visit, saved, rated, nearby, live, busy areas, circles); Check in on the map | `GET /map?bbox=&layers=` |
| Atlas | Your totals, top 10 countries by days, latest trips and check-ins; kept current while open; links to haunts and what's popular | `GET /stats`, `GET /stats/countries`, `GET /trips`, `GET /checkins?limit=5` |
| Social | Your circles' check-ins in full, public members' at city level | `GET /feed` |
| What's popular | This week, month or year, with everyone or for you | `GET /popular` |
| Your haunts | The places you go back to, and when | `GET /haunts` |
| Timeline | Newest first; search notes and place names; Made here / Foursquare / this year; pull to refresh; older pages as you scroll | `GET /checkins?q=&source=&from=&before=` |
| Check in | Your position (only while the app is open), your places nearby then the open reference, a note; or name a new place | `GET /checkins/places`, `POST /checkins` |
| Trips | Every trip, newest first; a trip's check-ins in order | `GET /trips`, `GET /checkins?from=&to=` |
| Lists | Saved, liked, yours and followed; a list's places open in Maps | `GET /lists`, `GET /lists/{id}` |
| A check-in | Where and when (in its own local time), with whom; edit the note or remove one made here | `GET`, `PATCH`, `DELETE /checkins/{id}` |
| Account | Who you are and what the app may do; appearance (follow the device, Daylight, Night watch); sign out | `GET /me` |

Screens that show place data from Foursquare (the check-ins list, the check-in picker, a Foursquare check-in) carry
the "Powered by Foursquare" credit its terms require.

## Run it

1. Register the app at `/platform/dashboard` (no client secret: a native app is a public client) with the redirect
   URI `com.internetadventurer.app:/oauth`, and for Expo Go also the `exp://…/--/oauth` address the dev server
   prints (local network only).
2. `cp .env.example .env` and set `EXPO_PUBLIC_IA_CLIENT_ID` to its client id.
3. `pnpm install` at the repository root (one workspace, one lockfile), then `mise run mobile` in a development build
   (`npx expo run:ios` or `eas build --profile development`): the map uses MapLibre's native code, so Expo Go can't run it.

Checks: `pnpm --filter @internetadventurer/mobile typecheck` (or `pnpm turbo run typecheck`), `pnpm exec expo export --platform ios` (bundles without a device). Builds and store
submissions go through EAS (`npx eas-cli@latest build`); the bundle id and package are `com.internetadventurer.app`.

The app asks for `checkins`, `checkin` and `places`; the member can untick any of them on the consent screen.
