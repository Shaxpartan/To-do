# Todo by Overspill for Android

This Android app opens the existing Todo web workspace as a Trusted Web Activity. It uses the same accounts, guest flow, projects, and team invitations. Most web app changes are available without an Android release; changes to this wrapper, icon, or permissions require a new bundle. The app does not add its own tracking or replace web sign-in.

- Production site: https://todo.overspill.net/
- Android package: `net.overspill.todo`
- App version: `1.0.0` (code `1`)
- Android 7.0+ (API 24); compile and target API 36
- Android Browser Helper 2.8.0; Gradle 8.13 / Android Gradle Plugin 8.13.2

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

After Play App Signing is configured, publish an HTTPS `/.well-known/assetlinks.json` association on the production web host using the **Play App Signing SHA-256 fingerprint**. Native links cover only the home page and the invitation route. Verify that an invite preserves its fragment from a real chat, that sign-in returns to the same invite, and that guest mode and standard web workflows behave normally. Before Digital Asset Links are verified, the website can open in a browser Custom Tab.
