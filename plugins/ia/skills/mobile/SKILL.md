---
name: mobile
description: Builds, reviews and releases the Expo / React Native phone app. Use when changing apps/mobile, location or sign-in on the phone, or preparing an iOS or Android release.
---
# Phone app

The phone app is a client of the same public API as everyone else. It asks for as little as it can, keeps tokens in the
device's secure store, and works on every screen size.

## Process
1. **Read the app's own rules first** (its `AGENTS.md`): Expo changes fast, and training data is often out of date.
   Check the current Expo docs for any API you use.
2. **Same contract as the web:** call the documented API; never add a private endpoint for the app.
3. **Test:** type-check, `npx expo-doctor`, a bundle export, and unit tests for sign-in and token refresh.
4. **Release** through EAS profiles (`development`, `preview`, `production`), preview before production.

## The rules that matter most
- **Location:** foreground only, the narrowest accuracy that works (approximate when precise isn't needed); background
  location only if it is the core feature, with a prominent in-app disclosure and the store declarations.
- **Privacy:** tokens in the Keychain/Keystore (`expo-secure-store`), revocable per device; nothing personal in logs,
  caches, screenshots or backups. Expo packages ship their own privacy manifests.
- **Every screen:** both orientations and large screens (Android 16 ignores orientation locks at 600dp and wider),
  edge-to-edge, predictive back, dark mode, Dynamic Type / font scaling.
- **Stores:** current target SDK (Android API 36 since 31 Aug 2026; iOS 26 SDK since 28 Apr 2026); versions from EAS
  (`appVersionSource: remote`, auto-increment).
- **Updates over the air:** only with `expo-updates`, a `fingerprint` runtime version, a staged rollout and a tested rollback.

Full checklist with sources: [references/checklist.md](references/checklist.md). Store and release steps:
`ops/docs/release-mobile.md`.

## Red flags
- A new permission, or background location, without a written reason.
- A native module added without a development build.
- `ios/` or `android/` folders edited by hand (they are generated).

## Verification
Type-check, `expo-doctor`, the export, the unit tests; for a release, a preview build installed and signed in on a real
device of each platform.

## In Internet Adventurer
`apps/mobile`: Expo Router, `expo-location`, `expo-secure-store`, OAuth with PKCE against the public API; profiles in
`apps/mobile/eas.json`. Releasing is the maintainer's job.

## Learnings
- 2026-12-04: `app.json` no longer locks portrait; Android 16 ignored it on large screens anyway.
