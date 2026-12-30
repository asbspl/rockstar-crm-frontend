package com.rockstar.crm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.content.pm.PackageManager;

public class FieldTrackingBootReceiver extends BroadcastReceiver {

    public static final String ACTION_RESTART_TRACKING =
        "com.rockstar.crm.RESTART_FIELD_TRACKING";

    @Override
    public void onReceive(Context context, Intent intent) {

        if (intent == null) return;

        String action = intent.getAction();

        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !ACTION_RESTART_TRACKING.equals(action)) {
            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(
            "field_tracking",
            Context.MODE_PRIVATE
        );

        boolean trackingEnabled = prefs.getBoolean(
            "tracking_enabled",
            false
        );

        if (!trackingEnabled) {
            FieldTrackingService.recordLifecycleDiagnostic(
                context,
                "RECEIVER_SKIPPED",
                "Tracking is manually disabled"
            );
            return;
        }

        int sessionId = prefs.getInt("session_id", 0);
        String apiBaseUrl = prefs.getString("api_base_url", null);
        String accessToken = prefs.getString("access_token", null);
        String refreshToken = prefs.getString("refresh_token", "");

        if (sessionId <= 0
                || apiBaseUrl == null
                || apiBaseUrl.trim().isEmpty()
                || accessToken == null
                || accessToken.trim().isEmpty()) {

            FieldTrackingService.recordLifecycleDiagnostic(
                context,
                "RECEIVER_SKIPPED",
                "Session credentials unavailable"
            );
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && context.checkSelfPermission(
                    android.Manifest.permission.ACCESS_FINE_LOCATION
                ) != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                && context.checkSelfPermission(
                    android.Manifest.permission.ACCESS_BACKGROUND_LOCATION
                ) != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        // Do not start another service if the current one is still alive.
        if (FieldTrackingService.isServiceInstanceRunning()) {

            FieldTrackingService.recordLifecycleDiagnostic(
                context,
                "RECOVERY_NOT_NEEDED",
                "Tracking service is already running"
            );

            return;
        }

        Intent serviceIntent = new Intent(
            context,
            FieldTrackingService.class
        );

        serviceIntent.putExtra("session_id", sessionId);
        serviceIntent.putExtra("api_base_url", apiBaseUrl);
        serviceIntent.putExtra("access_token", accessToken);
        serviceIntent.putExtra("refresh_token", refreshToken);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }

            FieldTrackingService.recordLifecycleDiagnostic(
                context,
                "RECOVERY_SERVICE_START_REQUESTED",
                "Session ID=" + sessionId + ", action=" + action
            );

        } catch (Exception error) {

            FieldTrackingService.recordLifecycleDiagnostic(
                context,
                "RECOVERY_SERVICE_START_FAILED",
                error.getClass().getSimpleName()
                    + ": " + error.getMessage()
            );

            android.util.Log.e(
                "FieldTracking",
                "Unable to restart tracking service.",
                error
            );
        }
    }
}