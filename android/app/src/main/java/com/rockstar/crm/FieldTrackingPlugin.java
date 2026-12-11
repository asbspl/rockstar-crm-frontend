package com.rockstar.crm;

import android.Manifest;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

@CapacitorPlugin(
    name = "FieldTracking",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "backgroundLocation",
            strings = {
                Manifest.permission.ACCESS_BACKGROUND_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = {
                Manifest.permission.POST_NOTIFICATIONS
            }
        )
    }
)
public class FieldTrackingPlugin extends Plugin {

@PluginMethod
public void requestPermissions(PluginCall call) {
    continuePermissionFlow(call);
}

private void continuePermissionFlow(PluginCall call) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
        getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {

        requestPermissionForAlias(
            "location",
            call,
            "locationPermissionCallback"
        );
        return;
    }

    continueBackgroundPermission(call);
}

@PermissionCallback
private void locationPermissionCallback(PluginCall call) {
    if (getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
        != PackageManager.PERMISSION_GRANTED) {

        call.reject("Precise Location permission is required. Allow precise location and retry.");
        return;
    }

    continueBackgroundPermission(call);
}

private void continueBackgroundPermission(PluginCall call) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        getContext().checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Intent intent = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);

            call.reject(
                "Enable Background Location: App Settings > Permissions > Location > Allow all the time. Then tap Start Tracking again."
            );
            return;
        }

        requestPermissionForAlias(
            "backgroundLocation",
            call,
            "backgroundLocationPermissionCallback"
        );
        return;
    }

    continueNotificationPermission(call);
}

@PermissionCallback
private void backgroundLocationPermissionCallback(PluginCall call) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        getContext().checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {

        call.reject("Background Location permission is required. Allow it and retry.");
        return;
    }

    continueNotificationPermission(call);
}

private void continueNotificationPermission(PluginCall call) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        getContext().checkSelfPermission(
            Manifest.permission.POST_NOTIFICATIONS
        ) != PackageManager.PERMISSION_GRANTED) {

        requestPermissionForAlias(
            "notifications",
            call,
            "notificationPermissionCallback"
        );
        return;
    }

    call.resolve(new JSObject().put("granted", true));
}

@PermissionCallback
private void notificationPermissionCallback(PluginCall call) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {

        call.reject("Notification permission is required. Allow notifications and retry.");
        return;
    }

    call.resolve(new JSObject().put("granted", true));
}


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

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                        != PackageManager.PERMISSION_GRANTED) {
            call.reject("Precise Location permission is required.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                getContext().checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                        != PackageManager.PERMISSION_GRANTED) {
            call.reject("Background Location permission is required.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
            call.reject("Notification permission is required.");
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
            call.reject(
                    "Android denied starting the location foreground service. Check location permission and Android system settings.",
                    error
            );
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
