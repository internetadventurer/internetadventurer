# Releasing the phone app

How the Expo app in the app repository's `mobile/` reaches TestFlight, the App Store and Google Play, and how a
fix reaches phones without a store review. How it's built: [The phone app](https://github.com/internetadventurer/internetadventurer.com/blob/main/docs/mobile.md).

## Once: the accounts

| What | Set up |
|---|---|
| Expo | an Expo organisation `internetadventurer`; run `npx eas-cli@latest init` in `mobile/` once to link the project (it adds its id to `app.json`) |
| Apple | an Apple Developer Program membership; the bundle id `com.internetadventurer.app`; an App Store Connect app; an App Store Connect API key for EAS, stored in EAS, never in the repository |
| Google | a Google Play developer account; the package `com.internetadventurer.app`; a service account with release access, its key stored in EAS |
| The API | a production app at internetadventurer.com/platform/dashboard (no secret: a public client) with the redirect URI `com.internetadventurer.app:/oauth`, approved; its client id becomes `EXPO_PUBLIC_IA_CLIENT_ID` in EAS's environment for production |

Signing keys and store credentials live in EAS; nobody keeps them on a laptop.

## A store release

1. **Check** in `mobile/`: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo export --platform ios`.
2. **Version:** raise `version` in `mobile/app.json` (what people see); EAS raises the build numbers.
3. **Build** both platforms in the cloud:

   ```sh
   cd mobile && npx eas-cli@latest build --platform all --profile production
   ```

4. **Test** the builds: iOS through TestFlight, Android through an internal testing track. Sign in, check in, search.
5. **Submit**: `npx eas-cli@latest submit --platform all --latest`, then finish the listing and send it for review
   in App Store Connect and Google Play. Each store's listing links the privacy policy
   (https://internetadventurer.com/privacy-policy) and says location is used only while the app is open.

## A fix without a store release

JavaScript-only changes can go out over the air:

```sh
cd mobile && npx eas-cli@latest update --branch production --message "Fix the check-in note"
```

Anything that adds a native library or changes `app.json`'s native settings needs a new store build instead.

## When something goes wrong

| Problem | Fix |
|---|---|
| Sign-in returns to the app with an error | the redirect URI on the platform app must be exactly `com.internetadventurer.app:/oauth`, and the app approved |
| An over-the-air update broke something | `eas update:republish` the previous update to the same branch |
| A store rejected the build for location wording | the purpose strings are in `mobile/app.json` (`infoPlist` and the `expo-location` plugin) |
