# Todo by Overspill for Android

This Android app opens the existing Todo web workspace in an Android WebView so the native app can place one banner outside web content. It uses the same accounts, guest flow, projects, and team invitations. Most web app changes are available without an Android release; changes to this wrapper, icon, or permissions require a new bundle. Android-only test ads and Play Billing run separately from the web app; the browser site does not load those SDKs.

- Production site: https://todo.overspill.net/
- Android package: `net.overspill.todo`
- App version: `1.0.1` (code `2`)
- Android 7.0+ (API 24); compile and target API 36
- Gradle 8.13 / Android Gradle Plugin 8.13.2; Play Billing 8.3.0, Google Mobile Ads 25.5.0, UMP 4.0.0

## Build a release App Bundle

Install JDK 17 or newer, Android SDK platform 36, and Android SDK Build Tools 35.0.0. Configure `ANDROID_HOME` or an untracked `local.properties` file. Put the following in a private local file and set `TODO_UPLOAD_SIGNING_PROPERTIES` to its absolute path:

```properties
storeFile=/absolute/path/to/upload.p12
storePassword=<private>
keyAlias=todo-upload
keyPassword=<private>
```

From the repository root, run `cd android`, then `./gradlew :app:bundleRelease` (`gradlew.bat :app:bundleRelease` on Windows). The output is `app/build/outputs/bundle/release/app-release.aab`. The bundle is unsigned if no upload signing properties are supplied. For a local debug build, run `./gradlew :app:assembleDebug`. Never commit or share the upload key or its password. Back them up separately in secure storage controlled by the Play account owner. Google Play App Signing uses a separate app-signing certificate.

## Trust and testing

After Play App Signing is configured, publish an HTTPS `/.well-known/assetlinks.json` association on the production web host using the **Play App Signing SHA-256 fingerprint**. Native links cover only the home page and the invitation route. Verify that an invite preserves its fragment from a real chat, that sign-in returns to the same invite, and that guest mode and standard web workflows behave normally. If app links are not verified or the app is not installed, invitations still open in a normal browser.

## Android ads and a one-time purchase

- Closed builds use Google’s adaptive-banner test unit unless explicitly built with `TODO_LIVE_ADS=true`. Leave it unset for closed testing. No interstitials, no ads injected in the web app, and the banner hides during login, invitations, native dialogs and while the keyboard is open.
- The Google Play one-time product is `remove_ads_lifetime`. Configure USD 5.00 in Play Console; the app displays the localized price Play returns. A successful purchase is acknowledged and never consumed. Restore purchases is available from App settings. Purchase state is rechecked when the app resumes.
- This candidate relies on PURCHASED state and acknowledgement from Play Billing. Add server-side token verification against the Play Developer API and check refund/revocation behavior before production. After changing the app’s web engine, people who previously used guest mode in Chrome need to export and import their tasks; cloud accounts can sign in again.
- Test on a Play-installed Android phone: signup/login/recovery with Turnstile, guest data after relaunch, invite fragment across sign-in, image and JSON import, PDF or other unexpected downloads blocked, JSON and recovery text export, back gestures, consent choices, pending/cancel/restore, and an approved test payment. Do not ship or ask testers to click live ads.
