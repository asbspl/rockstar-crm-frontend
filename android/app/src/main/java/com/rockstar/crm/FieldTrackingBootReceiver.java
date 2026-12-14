package com.rockstar.crm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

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
        SharedPreferences prefs = context.getSharedPreferences("field_tracking", Context.MODE_PRIVATE);
        int sessionId = prefs.getInt("session_id", 0);
        String apiBaseUrl = prefs.getString("api_base_url", null);
        String accessToken = prefs.getString("access_token", null);
        String refreshToken = prefs.getString("refresh_token", null);
        if (sessionId <= 0 || apiBaseUrl == null || accessToken == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
        context.checkSelfPermission(
            android.Manifest.permission.ACCESS_FINE_LOCATION
        ) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
    return;
}

if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
        context.checkSelfPermission(
            android.Manifest.permission.ACCESS_BACKGROUND_LOCATION
        ) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
    return;
}

        Intent serviceIntent = new Intent(context, FieldTrackingService.class);
        serviceIntent.putExtra("session_id", sessionId);
        serviceIntent.putExtra("api_base_url", apiBaseUrl);
        serviceIntent.putExtra("access_token", accessToken);
        serviceIntent.putExtra("refresh_token", refreshToken);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(serviceIntent);
        } else {
            context.startService(serviceIntent);
        }
    }
    
}
