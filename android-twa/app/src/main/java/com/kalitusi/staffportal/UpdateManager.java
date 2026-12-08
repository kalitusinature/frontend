package com.kalitusi.staffportal;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

final class UpdateManager {
    private static final String VERSION_ENDPOINT = "https://admin.kalitusi.com/version.json";
    private static final String PREFERENCES = "kalitusi_android_updates";
    private static final String TRUSTED_HOST = "admin.kalitusi.com";
    private static final String TRUSTED_DOWNLOAD_HOST = "downloads.admin.kalitusi.com";
    private static final int TIMEOUT_MILLIS = 15000;
    private static final long MAX_MANIFEST_BYTES = 64 * 1024;
    private static final long MAX_APK_BYTES = 150L * 1024L * 1024L;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    interface CheckCallback {
        void onComplete(Release release, Exception error);
    }

    interface ProgressCallback {
        void onProgress(long downloadedBytes, long totalBytes);
    }

    interface DownloadCallback {
        void onComplete(File apk, Exception error);
    }

    static final class Release {
        final String versionName;
        final int versionCode;
        final URL apkUrl;
        final String sha256;
        final long apkSizeBytes;
        final String releaseNotes;
        final String releaseDate;
        final boolean mandatory;
        final int minimumSupportedVersionCode;

        Release(
                String versionName,
                int versionCode,
                URL apkUrl,
                String sha256,
                long apkSizeBytes,
                String releaseNotes,
                String releaseDate,
                boolean mandatory,
                int minimumSupportedVersionCode
        ) {
            this.versionName = versionName;
            this.versionCode = versionCode;
            this.apkUrl = apkUrl;
            this.sha256 = sha256;
            this.apkSizeBytes = apkSizeBytes;
            this.releaseNotes = releaseNotes;
            this.releaseDate = releaseDate;
            this.mandatory = mandatory;
            this.minimumSupportedVersionCode = minimumSupportedVersionCode;
        }
    }

    private UpdateManager() {
    }

    static void checkForUpdate(Context context, CheckCallback callback) {
        Context appContext = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            SharedPreferences preferences =
                    appContext.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
            preferences.edit().putLong("last_check_at", System.currentTimeMillis()).apply();
            try {
                Release release = fetchRelease(appContext);
                preferences.edit()
                        .putBoolean("update_available", release != null)
                        .putInt("available_version_code", release == null ? 0 : release.versionCode)
                        .putString("available_version_name", release == null ? "" : release.versionName)
                        .apply();
                MAIN.post(() -> callback.onComplete(release, null));
            } catch (Exception error) {
                MAIN.post(() -> callback.onComplete(null, error));
            }
        });
    }

    static long getLastCheckTime(Context context) {
        return context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .getLong("last_check_at", 0L);
    }

    static void clearAvailableUpdate(Context context) {
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .edit()
                .putBoolean("update_available", false)
                .putInt("available_version_code", 0)
                .putString("available_version_name", "")
                .apply();
    }

    static boolean hasConfirmedPendingInstall(Context context) {
        int expectedVersionCode = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .getInt("pending_install_code", 0);
        if (expectedVersionCode == 0) {
            return false;
        }
        try {
            return getInstalledVersionCode(context) >= expectedVersionCode;
        } catch (Exception error) {
            android.util.Log.e("KalitusiUpdater", "Could not confirm the installed update.", error);
            return false;
        }
    }

    static int getInstalledVersionCode(Context context) throws Exception {
        PackageInfo info = getInstalledPackageInfo(context);
        return packageVersionCode(info);
    }

    static String getInstalledVersionName(Context context) throws Exception {
        PackageInfo info = getInstalledPackageInfo(context);
        return info.versionName == null ? "unknown" : info.versionName;
    }

    static void downloadAndVerify(
            Context context,
            Release release,
            ProgressCallback progressCallback,
            DownloadCallback callback
    ) {
        Context appContext = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            File apk = null;
            try {
                apk = download(appContext, release, progressCallback);
                verifyDownloadedApk(appContext, release, apk);
                File verifiedApk = apk;
                MAIN.post(() -> callback.onComplete(verifiedApk, null));
            } catch (Exception error) {
                if (apk != null && apk.exists() && !apk.delete()) {
                    error.addSuppressed(new IOException("Could not remove the incomplete update file."));
                }
                MAIN.post(() -> callback.onComplete(null, error));
            }
        });
    }

    private static Release fetchRelease(Context context) throws Exception {
        URL endpoint = new URL(VERSION_ENDPOINT + "?_=" + System.currentTimeMillis());
        HttpsURLConnection connection = openHttps(endpoint);
        try {
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new IOException("Update information request failed (HTTP " + status + ").");
            }
            long contentLength = connection.getContentLengthLong();
            if (contentLength > MAX_MANIFEST_BYTES) {
                throw new IOException("Update information is larger than expected.");
            }
            JSONObject json = new JSONObject(readBounded(connection.getInputStream(), MAX_MANIFEST_BYTES));
            return parseRelease(context, json);
        } finally {
            connection.disconnect();
        }
    }

    private static Release parseRelease(Context context, JSONObject json) throws Exception {
        if (json.optInt("schemaVersion", 0) != 1) {
            throw new IOException("The update information uses an unsupported format.");
        }
        String versionName = requiredString(json, "versionName", 64);
        long versionCodeValue = json.optLong("versionCode", -1);
        long minimumVersionValue = json.optLong("minimumSupportedVersionCode", -1);
        long apkSize = json.optLong("apkSizeBytes", -1);
        String checksum = requiredString(json, "apkSha256", 64).toLowerCase(Locale.ROOT);
        String notes = json.optString("releaseNotes", "");
        String releaseDate = requiredString(json, "releaseDate", 32);
        boolean enabled = json.optBoolean("enabled", false);
        boolean mandatory = json.optBoolean("mandatory", false);

        if (versionCodeValue < 1 || versionCodeValue > Integer.MAX_VALUE
                || minimumVersionValue < 1 || minimumVersionValue > versionCodeValue) {
            throw new IOException("The update version numbers are invalid.");
        }
        if (apkSize < 1 || apkSize > MAX_APK_BYTES) {
            throw new IOException("The update APK size is invalid.");
        }
        if (!checksum.matches("[0-9a-f]{64}")) {
            throw new IOException("The update checksum is invalid.");
        }
        if (notes.length() > 12000) {
            throw new IOException("The update release notes are too long.");
        }

        URL apkUrl = validateTrustedUrl(requiredString(json, "apkUrl", 2048));
        if (!enabled) {
            return null;
        }

        int installedVersionCode = getInstalledVersionCode(context);
        int versionCode = (int) versionCodeValue;
        int minimumVersionCode = (int) minimumVersionValue;
        if (versionCode <= installedVersionCode) {
            return null;
        }
        if (versionCode < minimumVersionCode) {
            throw new IOException("The update feed has an invalid minimum supported version.");
        }

        return new Release(
                versionName,
                versionCode,
                apkUrl,
                checksum,
                apkSize,
                notes,
                releaseDate,
                mandatory || installedVersionCode < minimumVersionCode,
                minimumVersionCode
        );
    }

    private static String requiredString(JSONObject json, String key, int maxLength)
            throws JSONException, IOException {
        String value = json.optString(key, "").trim();
        if (value.isEmpty() || value.length() > maxLength) {
            throw new IOException("The update information is missing a valid " + key + ".");
        }
        return value;
    }

    private static URL validateTrustedUrl(String value) throws Exception {
        URL url = new URL(value);
        if (!"https".equalsIgnoreCase(url.getProtocol())
                || !TRUSTED_DOWNLOAD_HOST.equalsIgnoreCase(url.getHost())
                || (url.getPort() != -1 && url.getPort() != 443)
                || url.getUserInfo() != null
                || url.getQuery() != null
                || url.getRef() != null
                || !url.getPath().startsWith("/app/")) {
            throw new IOException("The update APK URL is not trusted.");
        }
        return url;
    }

    private static HttpsURLConnection openHttps(URL url) throws IOException {
        if (!"https".equalsIgnoreCase(url.getProtocol())
                || !(TRUSTED_HOST.equalsIgnoreCase(url.getHost())
                || TRUSTED_DOWNLOAD_HOST.equalsIgnoreCase(url.getHost()))
                || (url.getPort() != -1 && url.getPort() != 443)) {
            throw new IOException("The update server is not trusted.");
        }
        HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
        connection.setConnectTimeout(TIMEOUT_MILLIS);
        connection.setReadTimeout(TIMEOUT_MILLIS);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Accept", "application/json, application/vnd.android.package-archive");
        connection.setRequestProperty("Cache-Control", "no-cache, no-store");
        return connection;
    }

    private static File download(Context context, Release release, ProgressCallback callback)
            throws Exception {
        HttpsURLConnection connection = openHttps(release.apkUrl);
        File apk = null;
        boolean complete = false;
        try {
            File directory = new File(context.getFilesDir(), "updates");
            if (!directory.exists() && !directory.mkdirs()) {
                throw new IOException("Secure app storage is unavailable for the update.");
            }
            apk = File.createTempFile("kalitusi-update-", ".apk", directory);
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new IOException("APK download failed (HTTP " + status + ").");
            }
            long responseSize = connection.getContentLengthLong();
            if (responseSize > MAX_APK_BYTES
                    || (responseSize >= 0 && responseSize != release.apkSizeBytes)) {
                throw new IOException("The APK download size does not match the release information.");
            }

            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long downloaded = 0;
            long total = responseSize > 0 ? responseSize : release.apkSizeBytes;
            long lastReport = 0;
            try (InputStream input = new BufferedInputStream(connection.getInputStream());
                 BufferedOutputStream output = new BufferedOutputStream(new FileOutputStream(apk))) {
                byte[] buffer = new byte[32 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    downloaded += count;
                    if (downloaded > MAX_APK_BYTES || downloaded > release.apkSizeBytes) {
                        throw new IOException("The downloaded APK is larger than expected.");
                    }
                    digest.update(buffer, 0, count);
                    output.write(buffer, 0, count);
                    if (downloaded - lastReport >= 128 * 1024) {
                        long progress = downloaded;
                        MAIN.post(() -> callback.onProgress(progress, total));
                        lastReport = downloaded;
                    }
                }
            }
            long finalDownloaded = downloaded;
            MAIN.post(() -> callback.onProgress(finalDownloaded, total));
            if (downloaded != release.apkSizeBytes) {
                throw new IOException("The APK download was incomplete.");
            }
            byte[] expected = decodeHex(release.sha256);
            if (!MessageDigest.isEqual(expected, digest.digest())) {
                throw new IOException("The APK checksum could not be verified.");
            }
            complete = true;
            return apk;
        } catch (Exception error) {
            if (!complete && apk != null && apk.exists() && !apk.delete()) {
                error.addSuppressed(new IOException("Could not remove the incomplete update file."));
            }
            throw error;
        } finally {
            connection.disconnect();
        }
    }

    private static void verifyDownloadedApk(Context context, Release release, File apk)
            throws Exception {
        PackageManager packageManager = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
        PackageInfo downloadedInfo = packageManager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        if (downloadedInfo == null || !context.getPackageName().equals(downloadedInfo.packageName)) {
            throw new IOException("The downloaded APK is not the Kalitusi Admin application.");
        }
        if (packageVersionCode(downloadedInfo) != release.versionCode
                || !release.versionName.equals(downloadedInfo.versionName)) {
            throw new IOException("The downloaded APK version does not match the release information.");
        }

        PackageInfo installedInfo = getInstalledPackageInfo(context);
        if (!signerFingerprints(installedInfo).equals(signerFingerprints(downloadedInfo))) {
            throw new IOException("The downloaded APK was not signed with the installed Kalitusi key.");
        }
    }

    private static PackageInfo getInstalledPackageInfo(Context context) throws Exception {
        PackageManager packageManager = context.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
        return packageManager.getPackageInfo(context.getPackageName(), flags);
    }

    private static int packageVersionCode(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? (int) info.getLongVersionCode()
                : info.versionCode;
    }

    private static Set<String> signerFingerprints(PackageInfo info) throws Exception {
        Signature[] signatures;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) {
            SigningInfo signingInfo = info.signingInfo;
            signatures = signingInfo.getApkContentsSigners();
        } else {
            signatures = info.signatures;
        }
        if (signatures == null || signatures.length == 0) {
            throw new IOException("The APK signing certificate could not be read.");
        }

        Set<String> fingerprints = new HashSet<>();
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        for (Signature signature : signatures) {
            fingerprints.add(toHex(digest.digest(signature.toByteArray())));
        }
        return fingerprints;
    }

    private static String readBounded(InputStream input, long maxBytes) throws IOException {
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            long total = 0;
            while ((count = stream.read(buffer)) != -1) {
                total += count;
                if (total > maxBytes) {
                    throw new IOException("Update information is larger than expected.");
                }
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static byte[] decodeHex(String value) {
        byte[] bytes = new byte[value.length() / 2];
        for (int index = 0; index < bytes.length; index++) {
            int offset = index * 2;
            bytes[index] = (byte) Integer.parseInt(value.substring(offset, offset + 2), 16);
        }
        return bytes;
    }

    private static String toHex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            result.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        }
        return result.toString();
    }
}
