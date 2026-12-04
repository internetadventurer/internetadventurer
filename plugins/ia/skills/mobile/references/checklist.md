# Phone app: the checklist

Researched December 2026 from primary sources (each item names its source). Re-check a source before quoting it as
current; when one is out of date, update this file (see the skill-upkeep skill).

### Mobile release and location privacy
- **M1 Target API 36 (Android 16)** for new apps and updates from 31 Aug 2026 (extension to 1 Nov 2026 on request). [F] https://developer.android.com/google/play/requirements/target-sdk
- **M2 API 36 behaviour:** edge-to-edge cannot be opted out; on screens of 600dp or wider, orientation locks and non-resizable settings are ignored (games excepted); predictive back is on by default. [F] https://developer.android.com/about/versions/16/behavior-changes-16
- **M3 iOS:** upload with Xcode 26 and the iOS 26 SDK (required since 28 Apr 2026). EAS images for current SDKs already do this. [F] https://developer.apple.com/news/upcoming-requirements/?id=04282026a and https://expo.dev/blog/app-store-connect-minimum-sdk-26
- **M4 Privacy manifest:** Expo packages ship their own `PrivacyInfo`; add `expo.ios.privacyManifests` only for reasons Apple flags by email after upload. [F] https://docs.expo.dev/guides/apple-privacy/
- **M5 EAS hygiene:** `eas.json` profiles (development, preview, production), remote version source with auto-increment, preview before production. If you ship OTA: `runtimeVersion` policy `fingerprint`, staged rollout, tested rollback. [F] https://docs.expo.dev/eas-update/runtime-versions/ and https://expo.dev/blog/5-ota-update-best-practices-every-mobile-team-should-know
- **M6 Location:** ask for the narrowest scope. Foreground only. Approximate (`REDUCED`) when precise is not needed. Background location only if core, with prominent in-app disclosure, a Play declaration form and video. [F] https://support.google.com/googleplay/android-developer/answer/9799150?hl=en and https://docs.expo.dev/versions/v58.0.0/sdk/location-next.md
- **M7 Tokens in Keychain/Keystore; revocable device tokens; no sensitive data in logs, caches, snapshots or backups.** [F] https://cheatsheetseries.owasp.org/cheatsheets/Mobile_Application_Security_Cheat_Sheet.html and https://docs.expo.dev/versions/v58.0.0/sdk/securestore/

---

