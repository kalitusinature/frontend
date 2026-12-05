# Android app build

The staff portal already runs as an installable PWA at `https://admin.kalitusi.com`.
The Android package should be a Trusted Web Activity (TWA), so it opens that same
portal in Chrome and keeps its login, web push, and browser behavior. There is no
signed APK in the repository yet.

## Open the Android Studio project

The TWA project is included in `admin-portal/android-twa`. Open that folder in
Android Studio and let Gradle sync. Android Studio needs a JDK and Android SDK
installed. The chosen application ID is `com.kalitusi.staffportal`; keep it stable
once an APK is distributed.

If the hosted PWA manifest or Android settings change, regenerate the project
from `twa-manifest.json` with `npm run android:twa:update`.

## Build and sign without Android Studio

Install JDK 17 or newer and the Android SDK command-line tools. Set `JAVA_HOME`,
`ANDROID_HOME`, and `ANDROID_SDK_ROOT`, install the SDK platforms/build tools required
by the project, and accept the Android SDK licenses.

Run this from `admin-portal` in Windows PowerShell:

```powershell
npm run android:twa:build
```

The script creates a release keystore on its first run under
`%LOCALAPPDATA%\Kalitusi\AndroidSigning`. Its password is randomly generated and
stored encrypted with Windows DPAPI for the current Windows user; it is never
written to the repository or printed. Keep the `.jks` file and its encrypted
password backup safe. Future builds run under the same Windows account and reuse
that signing identity. Do not delete the keystore: every app update must use the
same signing key. For recovery on another machine, back up the key and arrange a
secure transfer of its password rather than committing either file.

The verified release APK is copied to `admin-portal/release/kalitusi-staff-1.0.2.apk`.
The `release/` folder is Git-ignored so the binary is not committed.
The generated release-certificate fingerprint is also written to
`admin-portal/public/.well-known/assetlinks.json`.

The application ID and release signing certificate must be deployed at
`https://admin.kalitusi.com/.well-known/assetlinks.json` for the TWA to open
full-screen without Chrome's browser controls. Deploy the generated public file
with the portal and verify it returns JSON over HTTPS. It contains the RELEASE
certificate fingerprint, not a debug fingerprint.

## Install and test

For ADB installation, enable Developer options and USB debugging on the Android
phone or tablet, connect it, approve the computer prompt, and run from
`admin-portal`:

```powershell
adb devices -l
adb install -r .\release\kalitusi-staff-1.0.2.apk
```

Alternatively, copy the APK to the device or download it from its HTTPS hosting
URL, open it with the Android Files app, and allow that app to install unknown
apps when prompted. Launch **Kalitusi Staff**, sign in with an existing staff
account, and verify portal navigation, notifications, and calling/messaging.

## Publish the APK download

The previously signed APK is hosted at
`https://downloads.admin.kalitusi.com/app/kalitusi-staff-1.0.0.apk`. To publish
the replacement build, upload `kalitusi-staff-1.0.2.apk` to
`https://downloads.admin.kalitusi.com/app/kalitusi-staff-1.0.2.apk` and update
`VITE_ANDROID_APP_URL` in `.env.production` to that URL. The sign-in page's
**Install App Now** callout opens the available browser-install options and uses
this public build-time setting to display the Android app download link.

Rebuild and deploy the portal after changing this setting. It is a public URL,
not a secret. Do not commit the APK or signing credentials to Git.
