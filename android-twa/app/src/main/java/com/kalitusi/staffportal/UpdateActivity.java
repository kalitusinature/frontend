package com.kalitusi.staffportal;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.File;
import java.text.DateFormat;
import java.util.Date;
import java.util.Locale;

public class UpdateActivity extends Activity {
    private static final int REQUEST_INSTALL_PERMISSION = 101;
    private static final int REQUEST_PACKAGE_INSTALLER = 102;
    private static final String PREFERENCES = "kalitusi_android_updates";
    private static final String PENDING_INSTALL_CODE = "pending_install_code";

    private TextView statusView;
    private TextView installedVersionView;
    private TextView latestVersionView;
    private TextView lastCheckView;
    private TextView releaseNotesView;
    private TextView fileSizeView;
    private ProgressBar downloadProgress;
    private Button updateButton;
    private Button laterButton;
    private Button retryButton;
    private UpdateManager.Release release;
    private File downloadedApk;
    private boolean mandatory;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(createContent());
        updateInstalledVersion();
        UpdateManager.clearAvailableUpdate(this);
        if (showConfirmedInstallIfPresent()) {
            return;
        }
        checkForUpdate();
    }

    @Override
    protected void onResume() {
        super.onResume();
        completeOrCancelPendingInstall();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_INSTALL_PERMISSION) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && getPackageManager().canRequestPackageInstalls()
                    && downloadedApk != null) {
                launchInstaller(downloadedApk);
            } else {
                showInstallPermissionRequired();
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (mandatory) {
            Toast.makeText(this, "Install this required update to continue.", Toast.LENGTH_LONG).show();
            return;
        }
        super.onBackPressed();
    }

    private View createContent() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.rgb(244, 247, 246));

        LinearLayout outer = new LinearLayout(this);
        outer.setGravity(Gravity.CENTER);
        outer.setPadding(dp(20), dp(28), dp(20), dp(28));

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(24), dp(26), dp(24), dp(24));
        GradientDrawable cardBackground = new GradientDrawable();
        cardBackground.setColor(Color.WHITE);
        cardBackground.setCornerRadius(dp(18));
        cardBackground.setStroke(dp(1), Color.rgb(225, 233, 229));
        card.setBackground(cardBackground);
        card.setElevation(dp(5));

        TextView brand = text("KALITUSI ADMIN", 11, Color.rgb(0, 139, 146), true);
        brand.setLetterSpacing(0.12f);
        card.addView(brand);

        TextView title = text("App update", 25, Color.rgb(32, 59, 56), true);
        LinearLayout.LayoutParams titleParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleParams.topMargin = dp(8);
        card.addView(title, titleParams);

        statusView = text("Checking for updates…", 14, Color.rgb(100, 117, 108), false);
        LinearLayout.LayoutParams statusParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        statusParams.topMargin = dp(12);
        card.addView(statusView, statusParams);

        installedVersionView = text("", 13, Color.rgb(74, 91, 82), false);
        LinearLayout.LayoutParams installedParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        installedParams.topMargin = dp(18);
        card.addView(installedVersionView, installedParams);

        lastCheckView = text("", 12, Color.rgb(113, 128, 120), false);
        LinearLayout.LayoutParams lastCheckParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lastCheckParams.topMargin = dp(6);
        card.addView(lastCheckView, lastCheckParams);

        latestVersionView = text("", 13, Color.rgb(74, 91, 82), false);
        LinearLayout.LayoutParams latestParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        latestParams.topMargin = dp(7);
        card.addView(latestVersionView, latestParams);

        fileSizeView = text("", 12, Color.rgb(113, 128, 120), false);
        LinearLayout.LayoutParams sizeParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sizeParams.topMargin = dp(8);
        card.addView(fileSizeView, sizeParams);

        releaseNotesView = text("", 13, Color.rgb(70, 87, 79), false);
        releaseNotesView.setMaxLines(8);
        releaseNotesView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams notesParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        notesParams.topMargin = dp(18);
        card.addView(releaseNotesView, notesParams);

        downloadProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        downloadProgress.setVisibility(View.GONE);
        LinearLayout.LayoutParams progressParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(7));
        progressParams.topMargin = dp(20);
        card.addView(downloadProgress, progressParams);

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.END);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams actionsParams = params(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actionsParams.topMargin = dp(24);
        card.addView(actions, actionsParams);

        laterButton = makeButton("Later", false);
        laterButton.setVisibility(View.GONE);
        laterButton.setOnClickListener(view -> finish());
        actions.addView(laterButton, buttonParams());

        retryButton = makeButton("Check again", false);
        retryButton.setVisibility(View.GONE);
        retryButton.setOnClickListener(view -> checkForUpdate());
        actions.addView(retryButton, buttonParams());

        updateButton = makeButton("Update now", true);
        updateButton.setVisibility(View.GONE);
        updateButton.setOnClickListener(view -> downloadUpdate());
        actions.addView(updateButton, buttonParams());

        outer.addView(card, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        scroll.addView(outer);
        return scroll;
    }

    private void checkForUpdate() {
        statusView.setText("Checking for updates…");
        retryButton.setVisibility(View.GONE);
        updateButton.setVisibility(View.GONE);
        UpdateManager.checkForUpdate(this, (available, error) -> {
            if (isFinishing()) {
                return;
            }
            updateInstalledVersion();
            UpdateManager.clearAvailableUpdate(this);
            if (error != null) {
                statusView.setText("Could not check for updates. Check your connection and try again.");
                laterButton.setVisibility(View.VISIBLE);
                retryButton.setVisibility(View.VISIBLE);
                return;
            }
            release = available;
            if (release == null) {
                statusView.setText("Kalitusi Admin is up to date.");
                laterButton.setVisibility(View.VISIBLE);
                latestVersionView.setText("");
                fileSizeView.setText("");
                releaseNotesView.setText("");
                retryButton.setVisibility(View.VISIBLE);
                return;
            }

            mandatory = release.mandatory;
            statusView.setText(mandatory
                    ? "This update is required to continue using Kalitusi Admin."
                    : "A newer version is ready to install.");
            latestVersionView.setText("Available version: " + release.versionName
                    + " (build " + release.versionCode + ")\nReleased: " + release.releaseDate);
            fileSizeView.setText("Download size: " + formatBytes(release.apkSizeBytes));
            releaseNotesView.setText(release.releaseNotes.isEmpty()
                    ? "Release notes are not available."
                    : "What's new\n" + release.releaseNotes);
            updateButton.setVisibility(View.VISIBLE);
            laterButton.setVisibility(mandatory ? View.GONE : View.VISIBLE);
            retryButton.setVisibility(View.GONE);
        });
    }

    private void downloadUpdate() {
        if (release == null) {
            checkForUpdate();
            return;
        }
        updateButton.setEnabled(false);
        laterButton.setEnabled(false);
        retryButton.setVisibility(View.GONE);
        downloadProgress.setVisibility(View.VISIBLE);
        downloadProgress.setIndeterminate(false);
        downloadProgress.setMax(1000);
        statusView.setText("Downloading and verifying the APK…");
        releaseNotesView.setText("Keep Kalitusi Admin open while the update downloads.");

        UpdateManager.downloadAndVerify(this, release, (downloadedBytes, totalBytes) -> {
            if (totalBytes > 0) {
                int progress = (int) Math.min(1000, downloadedBytes * 1000 / totalBytes);
                downloadProgress.setProgress(progress);
                statusView.setText("Downloading " + formatBytes(downloadedBytes)
                        + " of " + formatBytes(totalBytes) + "…");
            } else {
                downloadProgress.setIndeterminate(true);
                statusView.setText("Downloaded " + formatBytes(downloadedBytes) + "…");
            }
        }, (apk, error) -> {
            if (isFinishing()) {
                return;
            }
            updateButton.setEnabled(true);
            laterButton.setEnabled(true);
            if (error != null) {
                downloadProgress.setVisibility(View.GONE);
                statusView.setText(error.getMessage() == null
                        ? "The APK could not be downloaded or verified."
                        : error.getMessage());
                retryButton.setText("Try again");
                retryButton.setVisibility(View.VISIBLE);
                retryButton.setOnClickListener(view -> downloadUpdate());
                return;
            }
            downloadedApk = apk;
            statusView.setText("Download verified. Android will ask you to confirm installation.");
            showInstallerPermissionOrInstall();
        });
    }

    private void showInstallerPermissionOrInstall() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(this)
                    .setTitle("Allow Kalitusi Admin to update")
                    .setMessage("Android requires permission before Kalitusi Admin can open its verified update. On the next screen, enable \"Allow from this source\", then return here.")
                    .setNegativeButton("Not now", (dialog, which) -> {
                        statusView.setText("Installation permission was not granted.");
                        retryButton.setText("Continue update");
                        retryButton.setVisibility(View.VISIBLE);
                        retryButton.setOnClickListener(view -> showInstallerPermissionOrInstall());
                    })
                    .setPositiveButton("Open settings", (dialog, which) -> {
                        Intent settingsIntent = new Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName()));
                        startActivityForResult(settingsIntent, REQUEST_INSTALL_PERMISSION);
                    })
                    .show();
            return;
        }
        launchInstaller(downloadedApk);
    }

    private void launchInstaller(File apk) {
        if (apk == null || !apk.isFile()) {
            statusView.setText("The verified APK is no longer available. Download it again.");
            retryButton.setText("Download again");
            retryButton.setVisibility(View.VISIBLE);
            retryButton.setOnClickListener(view -> downloadUpdate());
            return;
        }
        try {
            Uri apkUri = FileProvider.getUriForFile(
                    this, getPackageName() + ".fileprovider", apk);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                    .putInt(PENDING_INSTALL_CODE, release.versionCode)
                    .apply();
            statusView.setText("Waiting for Android's package installer…");
            startActivityForResult(installIntent, REQUEST_PACKAGE_INSTALLER);
        } catch (Exception error) {
            statusView.setText("Android could not open the package installer. " + error.getMessage());
            retryButton.setText("Try again");
            retryButton.setVisibility(View.VISIBLE);
            retryButton.setOnClickListener(view -> launchInstaller(apk));
        }
    }

    private void completeOrCancelPendingInstall() {
        SharedPreferences preferences = getSharedPreferences(PREFERENCES, MODE_PRIVATE);
        int expectedVersionCode = preferences.getInt(PENDING_INSTALL_CODE, 0);
        if (expectedVersionCode == 0) {
            return;
        }
        try {
            int installedVersionCode = UpdateManager.getInstalledVersionCode(this);
            if (installedVersionCode >= expectedVersionCode) {
                preferences.edit().remove(PENDING_INSTALL_CODE).apply();
                statusView.setText("Update installed successfully. Kalitusi Admin is now on build "
                        + installedVersionCode + ".");
                updateInstalledVersion();
                updateButton.setVisibility(View.GONE);
                laterButton.setVisibility(View.VISIBLE);
                laterButton.setText("Done");
                retryButton.setVisibility(View.GONE);
                return;
            }
            preferences.edit().remove(PENDING_INSTALL_CODE).apply();
            statusView.setText("Installation was not completed. You can try again.");
            updateButton.setEnabled(true);
            retryButton.setText("Try again");
            retryButton.setVisibility(release == null ? View.GONE : View.VISIBLE);
            retryButton.setOnClickListener(view -> downloadUpdate());
        } catch (Exception error) {
            statusView.setText("Could not confirm whether the update was installed.");
        }
    }

    private boolean showConfirmedInstallIfPresent() {
        SharedPreferences preferences = getSharedPreferences(PREFERENCES, MODE_PRIVATE);
        int expectedVersionCode = preferences.getInt(PENDING_INSTALL_CODE, 0);
        if (expectedVersionCode == 0) {
            return false;
        }
        try {
            int installedVersionCode = UpdateManager.getInstalledVersionCode(this);
            if (installedVersionCode >= expectedVersionCode) {
                preferences.edit().remove(PENDING_INSTALL_CODE).apply();
                statusView.setText("Update installed successfully. Kalitusi Admin is now on build "
                        + installedVersionCode + ".");
                laterButton.setVisibility(View.VISIBLE);
                laterButton.setText("Done");
                return true;
            }
        } catch (Exception error) {
            statusView.setText("Could not confirm the installed app version.");
        }
        return false;
    }

    private void showInstallPermissionRequired() {
        statusView.setText("Allow installs from Kalitusi Admin in Android settings, then return and try again.");
        retryButton.setText("Open settings");
        retryButton.setVisibility(View.VISIBLE);
        retryButton.setOnClickListener(view -> showInstallerPermissionOrInstall());
    }

    private void updateInstalledVersion() {
        try {
            installedVersionView.setText("Installed version: "
                    + UpdateManager.getInstalledVersionName(this)
                    + " (build " + UpdateManager.getInstalledVersionCode(this) + ")");
        } catch (Exception error) {
            installedVersionView.setText("Installed version could not be read.");
        }
        long lastCheck = UpdateManager.getLastCheckTime(this);
        lastCheckView.setText(lastCheck > 0
                ? "Last checked: " + DateFormat.getDateTimeInstance().format(new Date(lastCheck))
                : "Last checked: not yet");
    }

    private TextView text(String value, int sizeSp, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        if (bold) {
            view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        }
        return view;
    }

    private Button makeButton(String label, boolean primary) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextSize(13);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setTextColor(primary ? Color.WHITE : Color.rgb(0, 122, 128));
        GradientDrawable background = new GradientDrawable();
        background.setColor(primary ? Color.rgb(0, 139, 146) : Color.rgb(240, 246, 243));
        background.setCornerRadius(dp(9));
        button.setBackground(background);
        return button;
    }

    private LinearLayout.LayoutParams buttonParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, dp(46));
        params.leftMargin = dp(8);
        return params;
    }

    private LinearLayout.LayoutParams params(int width, int height) {
        return new LinearLayout.LayoutParams(width, height);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private String formatBytes(long bytes) {
        if (bytes < 1024) {
            return bytes + " B";
        }
        if (bytes < 1024L * 1024L) {
            return String.format(Locale.getDefault(), "%.0f KB", bytes / 1024.0);
        }
        return String.format(Locale.getDefault(), "%.2f MB", bytes / (1024.0 * 1024.0));
    }
}
