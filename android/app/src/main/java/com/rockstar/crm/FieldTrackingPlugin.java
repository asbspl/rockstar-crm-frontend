package com.rockstar.crm;

import android.Manifest;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FieldTracking")
public class FieldTrackingPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        Integer sessionId = call.getInt("sessionId");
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
        getContext().stopService(new Intent(getContext(), FieldTrackingService.class));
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
    public void openAppSettings(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
