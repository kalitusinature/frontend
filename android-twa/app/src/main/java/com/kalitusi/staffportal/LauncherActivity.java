/*
 * Copyright 2020 Google Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.kalitusi.staffportal;

import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.SharedPreferences;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;


public class LauncherActivity
        extends com.google.androidbrowserhelper.trusted.LauncherActivity {

    private static final long UPDATE_CHECK_INTERVAL_MILLIS = 6L * 60L * 60L * 1000L;
    private static final String UPDATE_PREFERENCES = "kalitusi_android_updates";
    private final Handler updateHandler = new Handler(Looper.getMainLooper());
    private boolean activityResumed;
    private boolean updateActivityOpen;
    private final Runnable periodicUpdateCheck = new Runnable() {
        @Override
        public void run() {
            if (isFinishing()) {
                return;
            }
            checkForUpdates();
            updateHandler.postDelayed(this, UPDATE_CHECK_INTERVAL_MILLIS);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Setting an orientation crashes the app due to the transparent background on Android 8.0
        // Oreo and below. We only set the orientation on Oreo and above. This only affects the
        // splash screen and Chrome will still respect the orientation.
        // See https://github.com/GoogleChromeLabs/bubblewrap/issues/496 for details.
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        } else {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        }
        checkForUpdates();
        updateHandler.postDelayed(periodicUpdateCheck, UPDATE_CHECK_INTERVAL_MILLIS);
    }

    @Override
    protected void onResume() {
        super.onResume();
        activityResumed = true;
        if (updateActivityOpen) {
            updateActivityOpen = false;
        }
        maybeOpenUpdateActivity();
    }

    @Override
    protected void onPause() {
        activityResumed = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        updateHandler.removeCallbacks(periodicUpdateCheck);
        super.onDestroy();
    }

    @Override
    protected Uri getLaunchingUrl() {
        // Get the original launch Url.
        Uri uri = super.getLaunchingUrl();
        if (uri == null) {
            return null;
        }
        Uri.Builder builder = uri.buildUpon()
                .appendQueryParameter("kalitusiAndroid", "1")
                .appendQueryParameter("kalitusiUpdateLastCheck",
                        Long.toString(UpdateManager.getLastCheckTime(this)));
        try {
            PackageInfo appInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? appInfo.getLongVersionCode()
                    : appInfo.versionCode;
            builder.appendQueryParameter("kalitusiVersionName", appInfo.versionName)
                    .appendQueryParameter("kalitusiVersionCode", Long.toString(versionCode));
        } catch (PackageManager.NameNotFoundException error) {
            android.util.Log.e("KalitusiUpdater", "Could not read the installed app version.", error);
        }
        return builder.build();
    }

    private void checkForUpdates() {
        UpdateManager.checkForUpdate(this, (release, error) -> {
            if (error != null) {
                android.util.Log.w("KalitusiUpdater", "Update check failed.", error);
                return;
            }
            maybeOpenUpdateActivity();
        });
    }

    private void maybeOpenUpdateActivity() {
        if (!activityResumed || updateActivityOpen || isFinishing()) {
            return;
        }
        SharedPreferences preferences =
                getSharedPreferences(UPDATE_PREFERENCES, MODE_PRIVATE);
        boolean updateAvailable = preferences.getBoolean("update_available", false);
        boolean installationConfirmed = UpdateManager.hasConfirmedPendingInstall(this);
        if (!updateAvailable && !installationConfirmed) {
            return;
        }
        if (updateAvailable) {
            UpdateManager.clearAvailableUpdate(this);
        }
        updateActivityOpen = true;
        startActivity(new Intent(this, UpdateActivity.class));
    }
}
