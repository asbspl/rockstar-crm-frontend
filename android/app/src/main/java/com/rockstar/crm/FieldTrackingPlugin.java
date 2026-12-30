package com.rockstar.crm;

import android.Manifest;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import android.os.PowerManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import android.app.AlarmManager;
import android.content.Context;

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
public void getPermissionStatus(PluginCall call) {
    try {
        boolean locationEnabled = false;
        LocationManager locationManager =
            (LocationManager) getContext().getSystemService(
                android.content.Context.LOCATION_SERVICE
            );

        if (locationManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                locationEnabled = locationManager.isLocationEnabled();
            } else {
                locationEnabled =
                    locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                    || locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            }
        }

        boolean preciseLocationGranted =
            getContext().checkSelfPermission(
                Manifest.permission.ACCESS_FINE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED;

        boolean backgroundLocationGranted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
            || getContext().checkSelfPermission(
                Manifest.permission.ACCESS_BACKGROUND_LOCATION
            ) == PackageManager.PERMISSION_GRANTED;

        boolean notificationsGranted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || getContext().checkSelfPermission(
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED;

        ConnectivityManager connectivityManager =
            (ConnectivityManager) getContext().getSystemService(
                android.content.Context.CONNECTIVITY_SERVICE
            );

        boolean internetAvailable = false;

        if (connectivityManager != null) {
            Network network = connectivityManager.getActiveNetwork();

            if (network != null) {
                NetworkCapabilities capabilities =
                    connectivityManager.getNetworkCapabilities(network);

                internetAvailable =
                    capabilities != null
                    && capabilities.hasCapability(
                        NetworkCapabilities.NET_CAPABILITY_INTERNET
                    );
            }
        }

        PowerManager powerManager =
    (PowerManager) getContext().getSystemService(
        android.content.Context.POWER_SERVICE
    );

boolean batteryOptimizationIgnored =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
    (powerManager != null &&
        powerManager.isIgnoringBatteryOptimizations(
            getContext().getPackageName()
        ));



        JSObject result = new JSObject();
        result.put("locationEnabled", locationEnabled);
        result.put("preciseLocationGranted", preciseLocationGranted);
        result.put("backgroundLocationGranted", backgroundLocationGranted);
        result.put("notificationsGranted", notificationsGranted);
        result.put("internetAvailable", internetAvailable);
        result.put("batteryOptimizationIgnored", batteryOptimizationIgnored);

        call.resolve(result);

    } catch (Exception error) {
        call.reject("Unable to check device permissions.", error);
    }
}

@PluginMethod
public void requestPreciseLocation(PluginCall call) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
        getContext().checkSelfPermission(
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED) {

        call.resolve(new JSObject().put("granted", true));
        return;
    }

    requestPermissionForAlias(
        "location",
        call,
        "preciseLocationPermissionCallback"
    );
}

@PluginMethod
public void requestNotifications(PluginCall call) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        getContext().checkSelfPermission(
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED) {

        call.resolve(new JSObject().put("granted", true));
        return;
    }

    requestPermissionForAlias(
        "notifications",
        call,
        "notificationPermissionCallback"
    );
}

@PermissionCallback
private void notificationPermissionCallback(PluginCall call) {
    boolean granted =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        getContext().checkSelfPermission(
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED;

    call.resolve(new JSObject().put("granted", granted));
}

@PluginMethod
public void openLocationSettings(PluginCall call) {
    try {
        Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    } catch (Exception error) {
        call.reject("Unable to open Location Settings.", error);
    }
}

@PluginMethod
public void openBackgroundLocationSettings(PluginCall call) {
    try {
        Intent intent = new Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    } catch (Exception error) {
        call.reject("Unable to open App Permission Settings.", error);
    }
}

@PluginMethod
public void openInternetPanel(PluginCall call) {
    try {
        Intent intent;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            intent = new Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY);
        } else {
            intent = new Intent(Settings.ACTION_WIRELESS_SETTINGS);
        }

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    } catch (Exception error) {
        call.reject("Unable to open Internet Settings.", error);
    }
}

@PermissionCallback
private void preciseLocationPermissionCallback(PluginCall call) {
    boolean granted =
        getContext().checkSelfPermission(
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;

    call.resolve(new JSObject().put("granted", granted));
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

    if (sessionId == null || sessionId <= 0
            || apiBaseUrl == null || apiBaseUrl.trim().isEmpty()
            || accessToken == null || accessToken.trim().isEmpty()) {
        call.reject("sessionId, apiBaseUrl, and accessToken are required.");
        return;
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            && getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {
        call.reject("Precise Location permission is required.");
        return;
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            && getContext().checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
            != PackageManager.PERMISSION_GRANTED) {
        call.reject("Background Location permission is required.");
        return;
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
        call.reject("Notification permission is required.");
        return;
    }

    Context context = getContext();

    SharedPreferences prefs = context.getSharedPreferences(
        "field_tracking",
        Context.MODE_PRIVATE
    );

    // Save active tracking state and credentials before starting service.
    boolean saved = prefs.edit()
        .putBoolean("tracking_enabled", true)
        .putInt("session_id", sessionId)
        .putString("api_base_url", apiBaseUrl)
        .putString("access_token", accessToken)
        .putString("refresh_token", refreshToken)
        .commit();

    if (!saved) {
        call.reject("Unable to save tracking session.");
        return;
    }

    Intent intent = new Intent(
        context,
        FieldTrackingService.class
    );

    intent.putExtra("session_id", sessionId);
    intent.putExtra("api_base_url", apiBaseUrl);
    intent.putExtra("access_token", accessToken);
    intent.putExtra("refresh_token", refreshToken);

    try {

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }

        JSObject result = new JSObject();
        result.put("started", true);
        call.resolve(result);

    } catch (Exception error) {

        prefs.edit()
            .putBoolean("tracking_enabled", false)
            .commit();

        call.reject(
            "Unable to start tracking service. Check Android permissions and battery settings.",
            error
        );
    }
}


@PluginMethod
public void stop(PluginCall call) {

    Context context = getContext();

    try {

        SharedPreferences prefs = context.getSharedPreferences(
            "field_tracking",
            Context.MODE_PRIVATE
        );

        // Disable recovery first.
        boolean saved = prefs.edit()
            .putBoolean("tracking_enabled", false)
            .commit();

        if (!saved) {
            call.reject("Unable to save tracking stop state.");
            return;
        }

        FieldTrackingService.cancelTrackingRecovery(context);

        context.stopService(
            new Intent(context, FieldTrackingService.class)
        );

        prefs.edit()
            .remove("session_id")
            .remove("api_base_url")
            .remove("access_token")
            .remove("refresh_token")
            .commit();

        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);

    } catch (Exception error) {

        android.util.Log.e(
            "FieldTracking",
            "Unable to stop tracking service safely.",
            error
        );

        call.reject("Unable to stop tracking service.");
    }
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
    try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            call.resolve();
            return;
        }

        Intent intent = new Intent(
            Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS
        );

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);

        call.resolve();

    } catch (Exception error) {
        call.reject(
            "Unable to open Battery Optimization Settings.",
            error
        );
    }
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

        org.json.JSONArray gpsLogs = new org.json.JSONArray(
            prefs.getString("gps_diagnostics", "[]")
        );

        org.json.JSONArray lifecycleLogs = new org.json.JSONArray(
            prefs.getString("lifecycle_diagnostics", "[]")
        );

        JSObject result = new JSObject();

        result.put("logs", gpsLogs);
        result.put("lifecycleLogs", lifecycleLogs);

result.put(
    "trackingEnabled",
    prefs.getBoolean("tracking_enabled", false)
);

        result.put(
            "serviceRunning",
            FieldTrackingService.isServiceInstanceRunning()
        );

        result.put(
            "processId",
            android.os.Process.myPid()
        );

        call.resolve(result);

    } catch (Exception error) {
        call.reject("Unable to read GPS diagnostics", error);
    }
}


@PluginMethod
public void getTrackingRecoveryPermissionStatus(PluginCall call) {
    boolean granted = true;

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        AlarmManager alarmManager =
            (AlarmManager) getContext().getSystemService(
                android.content.Context.ALARM_SERVICE
            );

        granted = alarmManager != null
            && alarmManager.canScheduleExactAlarms();
    }

    JSObject result = new JSObject();
    result.put("granted", granted);
    call.resolve(result);
}

@PluginMethod
public void openTrackingRecoverySettings(PluginCall call) {
    try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            call.resolve(new JSObject().put("opened", true));
            return;
        }

        Intent intent = new Intent(
            Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
            Uri.parse("package:" + getContext().getPackageName())
        );

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);

        call.resolve(new JSObject().put("opened", true));

    } catch (Exception error) {
        call.reject(
            "Unable to open Alarms & reminders settings.",
            error
        );
    }
}

}
