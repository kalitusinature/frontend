# Kalitusi Resort Admin Portal

React + TypeScript staff portal for managing the Kalitusi Resort menu, incoming
orders, categories, lodges, and reservation requests.

## Local development

```powershell
npm ci
npm run dev
```

The app uses the production API by default. To point it at another backend,
copy `.env.example` to `.env.local` and set `VITE_API_BASE_URL`. This URL is
public configuration; never put staff passwords or API tokens in a Vite
environment file.

## Install on mobile

Deploy the app over HTTPS, then open it in a mobile browser. Android browsers
show an **Install app** action when the app is eligible; on iPhone or iPad, open
the app in Safari, tap **Share**, and choose **Add to Home Screen**. If Safari
shows an **Open as Web App** option, turn it on before adding. Remove any
existing browser shortcut and add the app from Safari to launch it standalone.
The app shell and static assets are available offline after the first visit,
but staff sign-in and resort data still require a connection to the API.

After 30 minutes in the signed-in portal, an install reminder appears if the
app is not installed. To enable background push, each staff member selects
**Enable push** and grants browser permission. The backend must have its VAPID
environment variables configured; subscriptions are saved per staff account
and device. New orders and pending reservation requests are delivered to all
active subscribed staff devices, including when the portal is not open. Push
delivery still depends on browser/OS settings and network connectivity. iOS
users must install the portal to the Home Screen first.

## Android APK updates

The Kalitusi Staff Android app is a Trusted Web Activity distributed directly
from the website. It checks `public/version.json` at launch and while the portal
is open. Staff can also check from **Settings → About**. Android's package
installer handles the actual install; users may need to allow installs from
Kalitusi Admin in Android settings.

Existing 1.0.3 installs predate the native updater and must install the first
updater-enabled release (1.0.4) once from the website. Later releases are
detected and installed through the in-app update flow.

To publish a release:

1. Increase `versionCode` and `versionName` in both
   `android-twa/app/build.gradle` and `android-twa/twa-manifest.json`. Never
   change the existing package ID or release signing key.
2. Run
   `npm run android:twa:build -- -ReleaseNotes "Describe the update"`.
   Add `-Mandatory` and `-MinimumSupportedVersionCode <code>` when needed. The
   release script verifies the package and signer, creates a versioned APK in
   `public/downloads/`, and writes its SHA-256, size, and release metadata to
   `public/version.json`.
   Use `-AllowPublishedVersionRebuild` only when rebuilding and re-signing the
   same versionCode for a correction; normal releases must always use a higher
   versionCode.
3. Deploy the site with the APK and `version.json`. Announcements are enabled
   by default; use `-DisableAnnouncement` to stage a release without prompting
   staff. The `enabled`, `releaseNotes`, `mandatory`, and
   `minimumSupportedVersionCode` can be edited in `version.json` without
   rebuilding the APK. Keep the generated APK URL, checksum, size, and version
   fields intact when editing the feed.

   Direct APK downloads are served from
   `https://downloads.admin.kalitusi.com/app/`; the native updater only trusts
   that Cloudflare host and `/app/` paths for APK downloads.

The release script refuses a versionCode that is not higher than the published
one, and it will not generate a replacement signing key if the original key
and its protected password are unavailable. A release must be installed and
confirmed by Android before the app reports success. Do not clear app data when
upgrading; the normal Android package update preserves sessions and local data.

## GitHub Pages deployment

The `frontend` repository is configured to build and deploy from the `main`
branch with GitHub Actions. In repository **Settings → Pages**, choose
**GitHub Actions** as the build and deployment source.

- **Default project site:** `https://kalitusinature.github.io/frontend/` (build with `VITE_BASE=/frontend/`)
- **Custom domain (e.g. `https://admin.kalitusi.com`):** build with `VITE_BASE=/` and configure the domain in GitHub Pages (add a `public/CNAME` file containing the domain so it persists across deploys). See [vite.config.ts](vite.config.ts) and [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml).

By default the app calls `https://api.kalitusi.com/api/v1` (see [src/api.ts](src/api.ts); override with `VITE_API_BASE_URL`) and signs staff in
through Django token authentication. The backend must include the deployed
frontend origin (for example, `https://admin.kalitusi.com` or
`https://kalitusinature.github.io`) in `CORS_ALLOWED_ORIGINS` and
`CSRF_TRUSTED_ORIGINS`. The browser session token is stored in `sessionStorage`
and is cleared on sign-out.

## Staff sections

- Dashboard with order and reservation totals and recent activity.
- Orders: search, filter, confirm, progress, and record payment at the resort.
- Menu products: create and edit products, pricing, categories, uploaded images, and visibility.
- Reservations: review, confirm, reject, check in, check out, or cancel lodge and cottage stays.
  The lifecycle is Pending Review → Confirmed → Checked In → Checked Out; rejected and cancelled requests are terminal.
- Categories and lodges/cottages: create and edit public menu and stay inventory.

Only active Django staff users can obtain an API token. No credential or token
is compiled into the public GitHub Pages bundle.

Product image uploads are sent to the Django staff API and stored in Cloudinary.
Configure `CLOUDINARY_NAME`, `CLOUDINARY_KEY`, and `CLOUDINARY_SECRET` on the
backend; the Cloudinary secret is never sent to the browser.
