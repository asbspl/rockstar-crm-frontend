package com.rockstar.crm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class FieldTrackingService extends Service implements LocationListener {
    private static final String CHANNEL_ID = "rockstar_field_tracking";
    private static final String QUEUE_KEY = "field_tracking_queue";
    private LocationManager locationManager;
    private int sessionId;
    private String apiBaseUrl;
    private String accessToken;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            sessionId = intent.getIntExtra("session_id", 0);
            apiBaseUrl = intent.getStringExtra("api_base_url");
            accessToken = intent.getStringExtra("access_token");
        }

        PendingIntent openApp = PendingIntent.getActivity(
            this, 0,
            new Intent(this, MainActivity.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Rockstar Field Tracking")
            .setContentText("GPS tracking is active")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(openApp)
            .setOngoing(true)
            .build();
        startForeground(1001, notification);

        try {
            locationManager.requestLocationUpdates(
                LocationManager.GPS_PROVIDER, 30000, 10, this
            );
            locationManager.requestLocationUpdates(
                LocationManager.NETWORK_PROVIDER, 30000, 20, this
            );
        } catch (SecurityException ignored) {
            stopSelf();
        }

        flushQueue();
        return START_STICKY;
    }

    @Override
    public void onLocationChanged(Location location) {
        if (sessionId <= 0 || apiBaseUrl == null || accessToken == null) return;
        long capturedAt = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
        String devicePointId = sessionId + "-" + capturedAt;
        JSONObject point = new JSONObject();
        try {
            point.put("session_id", sessionId);
            point.put("latitude", location.getLatitude());
            point.put("longitude", location.getLongitude());
            point.put("accuracy_meters", location.hasAccuracy() ? location.getAccuracy() : JSONObject.NULL);
            point.put("speed_mps", location.hasSpeed() ? location.getSpeed() : JSONObject.NULL);
            point.put("heading_degrees", location.hasBearing() ? location.getBearing() : JSONObject.NULL);
            point.put("captured_at", new java.util.Date(capturedAt).toInstant().toString());
            point.put("device_point_id", devicePointId);
            enqueuePoint(point);
        } catch (Exception ignored) {
            return;
        }
        flushQueue();
    }

    private void enqueuePoint(JSONObject point) {
        SharedPreferences prefs = getSharedPreferences("field_tracking", MODE_PRIVATE);
        try {
            String existing = prefs.getString(QUEUE_KEY, "[]");
            JSONArray queue = new JSONArray(existing);
            queue.put(point);
            prefs.edit().putString(QUEUE_KEY, queue.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    private void flushQueue() {
        new Thread(() -> {
            SharedPreferences prefs = getSharedPreferences("field_tracking", MODE_PRIVATE);
            try {
                JSONArray queue = new JSONArray(prefs.getString(QUEUE_KEY, "[]"));
                if (queue.length() == 0) return;
                JSONObject payload = new JSONObject();
                JSONArray points = new JSONArray();
                for (int i = 0; i < queue.length(); i++) points.put(queue.getJSONObject(i));
                payload.put("points", points);

                URL url = new URL(apiBaseUrl.replaceAll("/+$", "") + "/api/field-tracking/points");
                HttpURLConnection connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Authorization", "Bearer " + accessToken);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setDoOutput(true);
                byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body);
                }
                int code = connection.getResponseCode();
                if (code >= 200 && code < 300) {
                    prefs.edit().putString(QUEUE_KEY, "[]").apply();
                } else {
                    BufferedReader reader = new BufferedReader(
                        new InputStreamReader(connection.getErrorStream(), StandardCharsets.UTF_8)
                    );
                    reader.close();
                }
                connection.disconnect();
            } catch (Exception ignored) {
            }
        }).start();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Field Tracking", NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Keeps employee field tracking active");
            manager.createNotificationChannel(channel);
        }
    }

    @Override
    public void onDestroy() {
        if (locationManager != null) locationManager.removeUpdates(this);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
