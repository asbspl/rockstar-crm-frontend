package com.rockstar.crm;

import android.Manifest;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

@CapacitorPlugin(name = "FieldTracking")
public class FieldTrackingPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
Object rawSessionId = call.getData().opt("sessionId");
Integer sessionId = null;

if (rawSessionId instanceof Number) {
    sessionId = ((Number) rawSessionId).intValue();
} else if (rawSessionId instanceof String) {
    try {
        sessionId = Integer.parseInt((String) rawSessionId);
    } catch (NumberFormatException ignored) {
        sessionId = null;
    }
}

String apiBaseUrl = call.getString("apiBaseUrl");
String accessToken = call.getString("accessToken");
String refreshToken = call.getString("refreshToken", "");
        if (sessionId == null || sessionId <= 0 ||
                apiBaseUrl == null || apiBaseUrl.trim().isEmpty() ||
                accessToken == null || accessToken.trim().isEmpty()) {
            call.reject("sessionId, apiBaseUrl, and accessToken are required.");
            return;
        }

        if (getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                    != PackageManager.PERMISSION_GRANTED &&
                getContext().checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                    != PackageManager.PERMISSION_GRANTED) {
            call.reject("Location permission is required. Allow location access in Android app settings and retry.");
            return;
        }

        Intent intent = new Intent(getContext(), FieldTrackingService.class);
        intent.putExtra("session_id", sessionId);
        intent.putExtra("api_base_url", apiBaseUrl);
        intent.putExtra("access_token", accessToken);
        intent.putExtra("refresh_token", refreshToken);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(intent);
            } else {
                getContext().startService(intent);
            }
        } catch (SecurityException error) {
            call.reject("Android denied starting the location foreground service. Check location permission and Android system settings.", error);
            return;
        }

        JSObject result = new JSObject();
        result.put("started", true);
        call.resolve(result);
    }

@PluginMethod
public void stop(PluginCall call) {
    getContext().stopService(
        new Intent(getContext(), FieldTrackingService.class)
    );

    getContext()
        .getSharedPreferences("field_tracking", android.content.Context.MODE_PRIVATE)
        .edit()
        .remove("session_id")
        .remove("api_base_url")
        .remove("access_token")
        .remove("refresh_token")
        .apply();

    JSObject result = new JSObject();
    result.put("stopped", true);
    call.resolve(result);
}

    @PluginMethod
    public void flushBeforeStop(PluginCall call) {
        FieldTrackingService.flushRunningService((flushed) -> {
            if (!flushed) {
                call.reject("GPS points are still queued. Tracking remains active; reconnect and retry stopping.");
                return;
            }
            JSObject result = new JSObject();
            result.put("flushed", true);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void resume(PluginCall call) {
        FieldTrackingService.resumeRunningService();
        JSObject result = new JSObject();
        result.put("resumed", true);
        call.resolve(result);
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }


    @PluginMethod
    public void getAuthTokens(PluginCall call) {
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(
                "field_tracking",
                android.content.Context.MODE_PRIVATE
            );

            JSObject result = new JSObject();
            result.put("accessToken", prefs.getString("access_token", ""));
            result.put("refreshToken", prefs.getString("refresh_token", ""));
            result.put("sessionId", prefs.getInt("session_id", 0));

            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to read native auth tokens", error);
        }
    }

    @PluginMethod
    public void updateAuthTokens(PluginCall call) {
        try {
            String accessToken = call.getString("accessToken");
            String refreshToken = call.getString("refreshToken", "");

            if (accessToken == null || accessToken.trim().isEmpty()) {
                call.reject("Valid accessToken is required.");
                return;
            }

            FieldTrackingService.updateAuthTokens(
                getContext(),
                accessToken,
                refreshToken
            );

            JSObject result = new JSObject();
            result.put("updated", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to update native auth tokens", error);
        }
    }

        @PluginMethod
    public void getDiagnostics(PluginCall call) {
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(
                "field_tracking",
                android.content.Context.MODE_PRIVATE
            );

            String rawLogs = prefs.getString("gps_diagnostics", "[]");
            org.json.JSONArray logs = new org.json.JSONArray(rawLogs);

            JSObject result = new JSObject();
            result.put("logs", logs);
            call.resolve(result);

        } catch (Exception error) {
            call.reject("Unable to read GPS diagnostics", error);
        }
    }
}
