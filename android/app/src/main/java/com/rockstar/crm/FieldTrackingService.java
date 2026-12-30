package com.rockstar.crm;

import android.Manifest;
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
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.BatteryManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.os.PowerManager;
import android.app.Notification;
import android.app.AlarmManager;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicLong;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.Executors;
import android.os.HandlerThread;

public class FieldTrackingService extends Service implements LocationListener {
    private static final String CHANNEL_ID = "rockstar_field_tracking";
    private static final String PREFS_NAME = "field_tracking";
private static final long GPS_INTERVAL_MS = 5000;
private static final long NETWORK_INTERVAL_MS = 15000;

private static final float GPS_MIN_DISTANCE_METERS = 0f;
private static final float NETWORK_MIN_DISTANCE_METERS = 0f;

private static final long UPLOAD_INTERVAL_MS = 30000;
private static final long HEARTBEAT_INTERVAL_MS = 30000;

private static final int MAX_QUEUED_POINTS = 20000;
private static final int PAUSE_AT_POINTS = MAX_QUEUED_POINTS - 2;

private static final int UPLOAD_BATCH_SIZE = 50;

private HandlerThread locationThread;

private PowerManager.WakeLock trackingWakeLock;

private static final long TRACKING_WAKELOCK_TIMEOUT_MS =
    11L * 60L * 60L * 1000L;

    public interface FlushCallback {
        void onComplete(boolean flushed);
    }

    private static volatile FieldTrackingService runningService;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ScheduledExecutorService queueExecutor =
        Executors.newSingleThreadScheduledExecutor();

        // GPS points are persisted independently from network uploads.
private final ExecutorService locationPersistenceExecutor =
    Executors.newSingleThreadExecutor();

private final AtomicLong pointSequence = new AtomicLong(0);
private volatile boolean serviceDestroyed = false;
    private final Object locationLock = new Object();
    private LocationManager locationManager;
    private FieldTrackingQueueDb queueDb;
    private int sessionId;
    private String apiBaseUrl;
private volatile String accessToken;
private volatile String refreshToken;
    private Location lastAcceptedLocation;
    private boolean locationUpdatesRegistered;
private boolean flushSchedulerStarted;
private volatile boolean queueAtCapacity;
private volatile boolean stoppingForFlush;
private volatile boolean manualStopInProgress;
    private int retryAttempts;
    private long retryAtMillis;
    private long lastGpsCapturedAt;
    private long lastSuccessfulSyncAt;

private static final long LOCATION_WATCHDOG_INTERVAL_MS = 30000L;
private static final long LOCATION_STALE_AFTER_MS = 120000L;
private static final long LOCATION_RETRY_INTERVAL_MS = 30000L;

private volatile long lastLocationCallbackElapsedRealtime = 0L;
private volatile long lastLocationRegistrationAttemptElapsedRealtime = 0L;

private final Runnable locationWatchdog = new Runnable() {
    @Override
    public void run() {
        if (serviceDestroyed) return;

        try {
            if (stoppingForFlush || manualStopInProgress || queueAtCapacity) {
                return;
            }

            long now = SystemClock.elapsedRealtime();

            long lastCallback = lastLocationCallbackElapsedRealtime;
            long lastAttempt = lastLocationRegistrationAttemptElapsedRealtime;

            boolean callbackStale =
                lastCallback == 0L ||
                now - lastCallback >= LOCATION_STALE_AFTER_MS;

            boolean registrationMissing = !locationUpdatesRegistered;

            boolean retryAllowed =
                lastAttempt == 0L ||
                now - lastAttempt >= LOCATION_RETRY_INTERVAL_MS;

            if ((callbackStale || registrationMissing) && retryAllowed) {
recordLifecycleDiagnostic(
    FieldTrackingService.this,
    "WATCHDOG_RESTART_ATTEMPT",
    "callbackStale=" + callbackStale
        + ", registrationMissing=" + registrationMissing
);

                android.util.Log.w(
                    "FieldTracking",
                    "GPS WATCHDOG: Location callback missing. Re-registering."
                );

                lastLocationRegistrationAttemptElapsedRealtime = now;

                pauseLocationUpdates();

                registerLocationUpdates();

                android.util.Log.i(
                    "FieldTracking",
                    "GPS WATCHDOG: GPS registered="
                        + locationUpdatesRegistered
                        + ", callback age="
                        + (lastCallback == 0L ? -1 : now - lastCallback)
                );
            }

        } catch (Exception error) {
            android.util.Log.e(
                "FieldTracking",
                "GPS Watchdog recovery failed.",
                error
            );
        } finally {
    if (!serviceDestroyed) {

        // Renew WakeLock if its previous timeout expired.
        acquireTrackingWakeLock();

        mainHandler.postDelayed(
            this,
            LOCATION_WATCHDOG_INTERVAL_MS
        );
    }
}
    }
};

public static boolean isTrackingEnabled(Context context) {
    if (context == null) return false;

    SharedPreferences prefs = context.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE
    );

    return prefs.getBoolean("tracking_enabled", false);
}


public static void recordLifecycleDiagnostic(
        Context context,
        String event,
        String details
) {
    try {
        synchronized (FieldTrackingService.class) {
            SharedPreferences prefs = context.getSharedPreferences(
                PREFS_NAME,
                Context.MODE_PRIVATE
            );

            JSONArray logs = new JSONArray(
                prefs.getString("lifecycle_diagnostics", "[]")
            );

            JSONObject item = new JSONObject();
            item.put("event", event);
            item.put("details", details == null ? "" : details);
            item.put("timestamp", System.currentTimeMillis());
            item.put("process_id", android.os.Process.myPid());

            logs.put(item);

            JSONArray latest = new JSONArray();
            int start = Math.max(0, logs.length() - 100);

            for (int i = start; i < logs.length(); i++) {
                latest.put(logs.get(i));
            }

            // commit() is intentional: save before a possible process kill.
            prefs.edit()
                .putString("lifecycle_diagnostics", latest.toString())
                .commit();
        }
    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "Lifecycle diagnostic save failed.",
            error
        );
    }
}



    @Override
    public void onCreate() {
        super.onCreate();
        recordLifecycleDiagnostic(
    this,
    "SERVICE_CREATED",
    "Foreground tracking service created"
);
        runningService = this;
        createNotificationChannel();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        locationThread = new HandlerThread("FieldTrackingLocationThread");
locationThread.start();
        queueDb = new FieldTrackingQueueDb(this);
        SharedPreferences prefs = getSharedPreferences(
    PREFS_NAME,
    MODE_PRIVATE
);

lastGpsCapturedAt = prefs.getLong(
    "gps_last_captured_at",
    0L
);

double savedLat = Double.longBitsToDouble(
    prefs.getLong("gps_last_latitude", Double.doubleToLongBits(0d))
);

double savedLng = Double.longBitsToDouble(
    prefs.getLong("gps_last_longitude", Double.doubleToLongBits(0d))
);

if (lastGpsCapturedAt > 0
        && savedLat >= -90 && savedLat <= 90
        && savedLng >= -180 && savedLng <= 180) {

    Location savedLocation = new Location("saved");
    savedLocation.setLatitude(savedLat);
    savedLocation.setLongitude(savedLng);
    savedLocation.setTime(lastGpsCapturedAt);

    lastAcceptedLocation = savedLocation;
}
    }

private void acquireTrackingWakeLock() {
    try {
        PowerManager powerManager =
            (PowerManager) getSystemService(Context.POWER_SERVICE);

        if (powerManager == null) {
            android.util.Log.e(
                "FieldTracking",
                "PowerManager unavailable."
            );
            return;
        }

        if (trackingWakeLock == null) {
            trackingWakeLock = powerManager.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "RockstarCRM:FieldTracking"
            );

            trackingWakeLock.setReferenceCounted(false);
        }

        if (!trackingWakeLock.isHeld()) {
            trackingWakeLock.acquire(
                TRACKING_WAKELOCK_TIMEOUT_MS
            );

            android.util.Log.i(
                "FieldTracking",
                "Tracking WakeLock acquired."
            );
        }

    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "WakeLock acquire failed.",
            error
        );
    }
}

private void startLocationWatchdog() {
    mainHandler.removeCallbacks(locationWatchdog);

    if (lastLocationCallbackElapsedRealtime == 0L) {
        lastLocationCallbackElapsedRealtime =
            SystemClock.elapsedRealtime();
    }

    mainHandler.postDelayed(
        locationWatchdog,
        LOCATION_WATCHDOG_INTERVAL_MS
    );

    android.util.Log.i(
        "FieldTracking",
        "GPS Watchdog started."
    );
}

private void releaseTrackingWakeLock() {
    try {
        if (trackingWakeLock != null && trackingWakeLock.isHeld()) {
            trackingWakeLock.release();

            android.util.Log.i(
                "FieldTracking",
                "Tracking WakeLock released."
            );
        }
    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "WakeLock release failed.",
            error
        );
    }
}

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {



SharedPreferences prefs = getSharedPreferences(
    PREFS_NAME,
    MODE_PRIVATE
);

// Never restart a manually stopped tracking session.
if (!prefs.getBoolean("tracking_enabled", false)) {
    recordLifecycleDiagnostic(
        this,
        "SERVICE_START_BLOCKED",
        "Tracking is manually disabled"
    );

    stopSelf(startId);
    return START_NOT_STICKY;
}

int previousSessionId = sessionId;

if (intent != null) {
    int incomingSessionId = intent.getIntExtra("session_id", 0);

    String incomingApiBaseUrl =
        intent.getStringExtra("api_base_url");

    String incomingAccessToken =
        intent.getStringExtra("access_token");

    String incomingRefreshToken =
        intent.getStringExtra("refresh_token");

    sessionId = incomingSessionId > 0
        ? incomingSessionId
        : prefs.getInt("session_id", 0);

    apiBaseUrl = incomingApiBaseUrl != null
        ? incomingApiBaseUrl
        : prefs.getString("api_base_url", null);

    accessToken = incomingAccessToken != null
        ? incomingAccessToken
        : prefs.getString("access_token", null);

    refreshToken = incomingRefreshToken != null
        ? incomingRefreshToken
        : prefs.getString("refresh_token", "");

    prefs.edit()
        .putInt("session_id", sessionId)
        .putString("api_base_url", apiBaseUrl)
        .putString("access_token", accessToken)
        .putString("refresh_token", refreshToken)
        .commit();

} else {
    // START_STICKY restart: restore saved session.
    sessionId = prefs.getInt("session_id", 0);
    apiBaseUrl = prefs.getString("api_base_url", null);
    accessToken = prefs.getString("access_token", null);
    refreshToken = prefs.getString("refresh_token", "");
}

                recordLifecycleDiagnostic(
            this,
            "SERVICE_STARTED",
            "sessionId=" + sessionId
                + ", intentNull=" + (intent == null)
                + ", startId=" + startId
        );
        if (sessionId <= 0 ||
        apiBaseUrl == null || apiBaseUrl.trim().isEmpty() ||
        accessToken == null || accessToken.trim().isEmpty()) {

    stopSelf(startId);
    return START_NOT_STICKY;
}

        if (previousSessionId != sessionId) {
            synchronized (locationLock) {
                lastAcceptedLocation = null;
            }
        }

        cancelTrackingRecovery();

startForeground(1001, buildNotification(false));
acquireTrackingWakeLock();

lastLocationCallbackElapsedRealtime =
    SystemClock.elapsedRealtime();

lastLocationRegistrationAttemptElapsedRealtime = 0L;
queueAtCapacity = false;
registerLocationUpdates();
        startLocationWatchdog();

        if (!flushSchedulerStarted) {
            flushSchedulerStarted = true;
            queueExecutor.scheduleWithFixedDelay(
                () -> {
                    try {
                        flushQueue();
                    } catch (Exception error) {
                        android.util.Log.e(
                            "FieldTracking",
                            "Scheduled GPS upload failed.",
                            error
                        );
                    }
                },
                UPLOAD_INTERVAL_MS,
                UPLOAD_INTERVAL_MS,
                java.util.concurrent.TimeUnit.MILLISECONDS
            );
            queueExecutor.scheduleWithFixedDelay(
                this::sendHeartbeat,
                HEARTBEAT_INTERVAL_MS,
                HEARTBEAT_INTERVAL_MS,
                java.util.concurrent.TimeUnit.MILLISECONDS
            );
        }

        requestFlush();
        return START_STICKY;
    }

// @Override
// public void onLocationChanged(Location location) {
//     if (location == null || stoppingForFlush) return;

//     if (sessionId <= 0) {
//         recordLocationDiagnostic(location, false, "NO_ACTIVE_SESSION");
//         return;
//     }

//     if (queueAtCapacity) {
//         recordLocationDiagnostic(location, false, "QUEUE_FULL");
//         return;
//     }

//     double latitude = location.getLatitude();
//     double longitude = location.getLongitude();

//     if (!Double.isFinite(latitude) || latitude < -90 || latitude > 90 ||
//             !Double.isFinite(longitude) || longitude < -180 || longitude > 180) {
//         recordLocationDiagnostic(location, false, "INVALID_COORDINATES");
//         return;
//     }

//     long elapsedRealtime = SystemClock.elapsedRealtime();

//     synchronized (locationLock) {
//         if (lastAcceptedLocation != null) {
//             long elapsed = elapsedRealtime - lastAcceptedElapsedRealtime;
//             if (elapsed < MIN_POINT_INTERVAL_MS) {
//                 recordLocationDiagnostic(location, false, "MIN_INTERVAL_REJECTED");
//                 return;
//             }
//         }

//         lastAcceptedLocation = new Location(location);
//         lastAcceptedElapsedRealtime = elapsedRealtime;
//         lastGpsCapturedAt = location.getTime() > 0
//             ? location.getTime()
//             : System.currentTimeMillis();
//     }

//     recordLocationDiagnostic(location, true, "ACCEPTED");
//     enqueueLocation(new Location(location));
// }


@Override
public void onLocationChanged(Location location) {
    if (location == null || stoppingForFlush || serviceDestroyed) return;

    lastLocationCallbackElapsedRealtime =
    SystemClock.elapsedRealtime();

    if (sessionId <= 0) {
        recordLocationDiagnostic(location, false, "NO_ACTIVE_SESSION");
        return;
    }

    if (queueAtCapacity) {
        recordLocationDiagnostic(location, false, "QUEUE_FULL");
        return;
    }

    double latitude = location.getLatitude();
    double longitude = location.getLongitude();

    if (!Double.isFinite(latitude) || latitude < -90 || latitude > 90 ||
            !Double.isFinite(longitude) || longitude < -180 || longitude > 180) {
        recordLocationDiagnostic(location, false, "INVALID_COORDINATES");
        return;
    }

synchronized (locationLock) {
    lastAcceptedLocation = new Location(location);

    lastGpsCapturedAt = location.getTime() > 0
        ? location.getTime()
        : System.currentTimeMillis();
}

getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
    .edit()
    .putLong("gps_last_captured_at", lastGpsCapturedAt)
    .putLong(
        "gps_last_latitude",
        Double.doubleToLongBits(location.getLatitude())
    )
    .putLong(
        "gps_last_longitude",
        Double.doubleToLongBits(location.getLongitude())
    )
    .commit();

    // Persist the point on a dedicated local thread.
   android.util.Log.i(
        "FieldTracking",
        "GPS CALLBACK RECEIVED: provider="
                + location.getProvider()
                + ", accuracy="
                + location.getAccuracy()
                + ", lat="
                + location.getLatitude()
                + ", lon="
                + location.getLongitude()
);

recordLocationDiagnostic(location, true, "CALLBACK_RECEIVED");

// Persist the point on a dedicated local thread.
enqueueLocation(new Location(location));
}

private synchronized void recordLocationDiagnostic(
        Location location, boolean accepted, String reason) {
    try {
        SharedPreferences prefs =
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE);

        JSONArray logs = new JSONArray(
            prefs.getString("gps_diagnostics", "[]")
        );

        JSONObject item = new JSONObject();
        item.put("provider", location.getProvider());
        item.put("accuracy", location.hasAccuracy()
            ? location.getAccuracy() : JSONObject.NULL);
        item.put("latitude", location.getLatitude());
        item.put("longitude", location.getLongitude());
        item.put("captured_at", location.getTime());
        item.put("accepted", accepted);
        item.put("reason", reason);

        logs.put(item);

        JSONArray latest = new JSONArray();
        int start = Math.max(0, logs.length() - 100);

        for (int i = start; i < logs.length(); i++) {
            latest.put(logs.get(i));
        }

        prefs.edit()
            .putString("gps_diagnostics", latest.toString())
            .apply();

    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking", "GPS diagnostics save failed.", error
        );
    }
}

@Override
public void onProviderDisabled(String provider) {
    if (stoppingForFlush) return;

    enqueueTrackingEvent(
        "GPS_DISABLED",
        "Location provider disabled: " + provider,
        "android"
    );
    updateNotification(true);
}

@Override
public void onProviderEnabled(String provider) {
    if (stoppingForFlush) return;

    enqueueTrackingEvent(
        "RESUMED",
        "Location provider enabled: " + provider,
        "android"
    );
    updateNotification(false);
}
private void enqueueLocation(Location location) {
    if (location == null || serviceDestroyed) return;

    final int pointSessionId = sessionId;

    long capturedAt = location.getTime() > 0
        ? location.getTime()
        : System.currentTimeMillis();

    long elapsedNanos = location.getElapsedRealtimeNanos();

    if (elapsedNanos <= 0) {
        elapsedNanos = System.nanoTime();
    }

    String devicePointId = pointSessionId + "-"
        + elapsedNanos + "-"
        + pointSequence.incrementAndGet();

    JSONObject point = new JSONObject();

    try {
        point.put("session_id", pointSessionId);
        point.put("latitude", location.getLatitude());
        point.put("longitude", location.getLongitude());

        float accuracy = location.getAccuracy();

        point.put("accuracy_meters",
            location.hasAccuracy() &&
            Float.isFinite(accuracy) &&
            accuracy >= 0
                ? accuracy
                : JSONObject.NULL);

        float speed = location.getSpeed();

        point.put("speed_mps",
            location.hasSpeed() &&
            Float.isFinite(speed) &&
            speed >= 0
                ? speed
                : JSONObject.NULL);

        float heading = location.getBearing();

        point.put("heading_degrees",
            location.hasBearing() &&
            Float.isFinite(heading) &&
            heading >= 0 &&
            heading <= 360
                ? heading
                : JSONObject.NULL);

        point.put(
            "captured_at",
            new java.util.Date(capturedAt).toInstant().toString()
        );

        point.put("device_point_id", devicePointId);

    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "Unable to serialize a GPS point.",
            error
        );
        return;
    }

    try {
        locationPersistenceExecutor.execute(() -> {
            try {
               

                boolean inserted = queueDb.enqueue(
                    point,
                    MAX_QUEUED_POINTS
                );

                int queuedCount = queueDb.getCount();

if (!inserted) {
    android.util.Log.e(
        "FieldTracking",
        "GPS point could not be saved. Point ID="
            + devicePointId
    );

    mainHandler.post(() -> updateNotification(true));
    return;
}

                recordLocationDiagnostic(
                    location,
                    true,
                    "SAVED_TO_LOCAL_QUEUE"
                );

                android.util.Log.d(
                    "FieldTracking",
                    "GPS point saved locally. Queue size=" + queuedCount
                );



            } catch (Exception error) {
                android.util.Log.e(
                    "FieldTracking",
                    "GPS local persistence failed.",
                    error
                );

                mainHandler.post(() -> updateNotification(true));
            }
        });

    } catch (RuntimeException error) {
        android.util.Log.e(
            "FieldTracking",
            "GPS persistence executor rejected point.",
            error
        );
    }
}

    // private void registerLocationUpdates() {
    //     if (locationManager == null || locationUpdatesRegistered || queueAtCapacity) return;
    //     boolean registered = false;
    //     try {
    //         if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
    //             locationManager.requestLocationUpdates(
    //                 LocationManager.GPS_PROVIDER,
    //                 GPS_INTERVAL_MS,
    //                 GPS_MIN_DISTANCE_METERS,
    //                 this
    //             );
    //             registered = true;
    //         }
    //     } catch (SecurityException | IllegalArgumentException error) {
    //         android.util.Log.w("FieldTracking", "GPS provider is unavailable.", error);
    //     }
    //     try {
    //         if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
    //             locationManager.requestLocationUpdates(
    //                 LocationManager.NETWORK_PROVIDER,
    //                 NETWORK_INTERVAL_MS,
    //                 NETWORK_MIN_DISTANCE_METERS,
    //                 this
    //             );
    //             registered = true;
    //         }
    //     } catch (SecurityException | IllegalArgumentException error) {
    //         android.util.Log.w("FieldTracking", "Network location provider is unavailable.", error);
    //     }
    //     locationUpdatesRegistered = registered;
    //     if (!registered) updateNotification(true);
    // }

private void registerLocationUpdates() {
    if (locationManager == null || locationUpdatesRegistered || queueAtCapacity) {
        return;
    }

    Looper locationLooper = locationThread != null
            ? locationThread.getLooper()
            : Looper.getMainLooper();

    boolean gpsRegistered = false;
    boolean networkRegistered = false;

    try {
        if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    GPS_INTERVAL_MS,
                    GPS_MIN_DISTANCE_METERS,
                    this,
                    locationLooper
            );

            gpsRegistered = true;

            android.util.Log.i(
                    "FieldTracking",
                    "GPS provider registered successfully."
            );
        } else {
            android.util.Log.w(
                    "FieldTracking",
                    "GPS provider is disabled."
            );
        }

    } catch (SecurityException | IllegalArgumentException error) {
        android.util.Log.e(
                "FieldTracking",
                "GPS registration failed.",
                error
        );
    }

    try {
        if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
            locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    NETWORK_INTERVAL_MS,
                    NETWORK_MIN_DISTANCE_METERS,
                    this,
                    locationLooper
            );

            networkRegistered = true;

            android.util.Log.i(
                    "FieldTracking",
                    "Network provider registered successfully."
            );
        } else {
            android.util.Log.w(
                    "FieldTracking",
                    "Network provider is disabled."
            );
        }

    } catch (SecurityException | IllegalArgumentException error) {
        android.util.Log.e(
                "FieldTracking",
                "Network registration failed.",
                error
        );
    }

    locationUpdatesRegistered = gpsRegistered || networkRegistered;

        recordLifecycleDiagnostic(
        this,
        "LOCATION_REGISTRATION",
        "GPS=" + gpsRegistered + ", NETWORK=" + networkRegistered
    );

    android.util.Log.i(
            "FieldTracking",
            "Location registration status: GPS="
                    + gpsRegistered
                    + ", NETWORK="
                    + networkRegistered
    );

    if (!locationUpdatesRegistered) {
        updateNotification(true);

        android.util.Log.e(
                "FieldTracking",
                "No location provider could be registered."
        );
    }
}

    private void pauseLocationUpdates() {
        if (locationManager != null && locationUpdatesRegistered) {
            locationManager.removeUpdates(this);
        }
        locationUpdatesRegistered = false;
    }

    private void pauseForFullQueue() {
        queueAtCapacity = true;
        mainHandler.post(() -> {
            pauseLocationUpdates();
            updateNotification(true);
        });
    }

    private void resumeAfterDrain() {
        if (!queueAtCapacity || queueDb.getCount() >= PAUSE_AT_POINTS) return;
        queueAtCapacity = false;
        mainHandler.post(() -> {
            registerLocationUpdates();

            updateNotification(false);
        });
    }

    private void requestFlush() {
        queueExecutor.execute(this::flushQueue);
    }

private void flushQueue() {
    if (stoppingForFlush) return;
    if (System.currentTimeMillis() < retryAtMillis) return;
        if (!flushQueuedEvents()) {
    scheduleRetry();
    return;
}
        List<FieldTrackingQueueDb.QueueItem> batch = queueDb.getBatch(UPLOAD_BATCH_SIZE);
        if (batch.isEmpty()) {
            resumeAfterDrain();
            return;
        }
        try {
            if (!uploadBatch(batch)) {
                scheduleRetry();
                return;
            }
            queueDb.deleteThrough(batch.get(batch.size() - 1).id);
            lastSuccessfulSyncAt = System.currentTimeMillis();
            retryAttempts = 0;
            retryAtMillis = 0;
resumeAfterDrain();
        } catch (Exception error) {
            android.util.Log.e("FieldTracking", "GPS batch upload failed.", error);
            scheduleRetry();
        }
    }

    private boolean uploadBatch(List<FieldTrackingQueueDb.QueueItem> batch) throws Exception {
        JSONObject payload = new JSONObject();
        JSONArray points = new JSONArray();
        for (FieldTrackingQueueDb.QueueItem item : batch) {
            points.put(new JSONObject(item.payload));
        }
        payload.put("points", points);
        int responseCode = postJson(
            getApiUrl("/field-tracking/points"),
            payload.toString(),
            accessToken
        );
        if (responseCode == HttpURLConnection.HTTP_UNAUTHORIZED && refreshAccessToken()) {
            responseCode = postJson(
                getApiUrl("/field-tracking/points"),
                payload.toString(),
                accessToken
            );
        }
        return responseCode >= 200 && responseCode < 300;
    }

private boolean flushQueuedEvents() {
    try {
        while (true) {
            List<FieldTrackingQueueDb.QueueItem> events =
                queueDb.getEventBatch(100);

            if (events.isEmpty()) return true;

            JSONArray eventArray = new JSONArray();

            for (FieldTrackingQueueDb.QueueItem event : events) {
                eventArray.put(new JSONObject(event.payload));
            }

            JSONObject payload = new JSONObject();
            payload.put("events", eventArray);

            int code = postJson(
                getApiUrl("/field-tracking/events"),
                payload.toString(),
                accessToken
            );

            if (code == HttpURLConnection.HTTP_UNAUTHORIZED && refreshAccessToken()) {
                code = postJson(
                    getApiUrl("/field-tracking/events"),
                    payload.toString(),
                    accessToken
                );
            }

            if (code < 200 || code >= 300) {
                android.util.Log.w(
                    "FieldTracking",
                    "Queued event upload failed. HTTP " + code
                );
                return false;
            }

            queueDb.deleteEventsThrough(
                events.get(events.size() - 1).id
            );
        }
    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "Unable to flush queued tracking events.",
            error
        );
        return false;
    }
}


private void sendHeartbeat() {
    if (stoppingForFlush || sessionId <= 0) return;

    JSONObject payload = new JSONObject();
    try {
        payload.put("session_id", sessionId);
        payload.put("status", "ACTIVE");
        payload.put("gps_status", isGpsEnabled() ? "ENABLED" : "DISABLED");
        payload.put("network_status", isNetworkAvailable() ? "CONNECTED" : "OFFLINE");
        payload.put("location_permission_status", hasLocationPermission() ? "GRANTED" : "REVOKED");
        payload.put("last_heartbeat_at", new java.util.Date().toInstant().toString());
        payload.put("last_gps_point_at",
            lastGpsCapturedAt > 0
                ? new java.util.Date(lastGpsCapturedAt).toInstant().toString()
                : JSONObject.NULL);
        payload.put("last_successful_sync_at",
            lastSuccessfulSyncAt > 0
                ? new java.util.Date(lastSuccessfulSyncAt).toInstant().toString()
                : JSONObject.NULL);

        if (lastAcceptedLocation != null) {
            payload.put("last_known_latitude", lastAcceptedLocation.getLatitude());
            payload.put("last_known_longitude", lastAcceptedLocation.getLongitude());
        }

        BatteryManager batteryManager =
            (BatteryManager) getSystemService(Context.BATTERY_SERVICE);

        if (batteryManager != null) {
            int battery = batteryManager.getIntProperty(
                BatteryManager.BATTERY_PROPERTY_CAPACITY
            );
            payload.put("battery_level", battery);
        }
    } catch (Exception error) {
        android.util.Log.w(
            "FieldTracking",
            "Unable to build heartbeat.",
            error
        );
        return;
    }

    queueExecutor.execute(() -> {
        if (stoppingForFlush) return;

        String endpoint = getApiUrl("/field-tracking/heartbeat");

        try {
            int code = postJson(endpoint, payload.toString(), accessToken);

            if (code == HttpURLConnection.HTTP_UNAUTHORIZED) {
                android.util.Log.w(
                    "FieldTracking",
                    "Heartbeat returned HTTP 401. Attempting token refresh."
                );

                if (refreshAccessToken()) {
                    code = postJson(endpoint, payload.toString(), accessToken);
                } else {
                    android.util.Log.e(
                        "FieldTracking",
                        "Heartbeat failed: token refresh unsuccessful."
                    );
                }
            }

            if (code >= 200 && code < 300) {
                lastSuccessfulSyncAt = System.currentTimeMillis();

                android.util.Log.d(
                    "FieldTracking",
                    "Heartbeat synchronized. HTTP " + code
                );
            } else {
                android.util.Log.e(
                    "FieldTracking",
                    "Heartbeat upload failed. HTTP " + code
                    + ", networkAvailable=" + isNetworkAvailable()
                    + ", sessionId=" + sessionId
                );

                enqueueTrackingEvent(
                    "NETWORK_OFFLINE",
                    "Network heartbeat upload failed",
                    "device"
                );
            }
        } catch (Exception error) {
            android.util.Log.e(
                "FieldTracking",
                "Heartbeat request exception. Type="
                    + error.getClass().getSimpleName()
                    + ", message=" + error.getMessage()
                    + ", networkAvailable=" + isNetworkAvailable()
                    + ", sessionId=" + sessionId,
                error
            );

            enqueueTrackingEvent(
                "NETWORK_OFFLINE",
                "Network heartbeat upload failed",
                "device"
            );
        }
    });
}


    private boolean isGpsEnabled() {
        return locationManager != null &&
            (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
             locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER));
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager connectivity =
            (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivity == null) return false;
        android.net.Network network = connectivity.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities capabilities = connectivity.getNetworkCapabilities(network);
        return capabilities != null &&
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private boolean hasLocationPermission() {
        return getContextCompatCheck(Manifest.permission.ACCESS_FINE_LOCATION) ||
            getContextCompatCheck(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private boolean getContextCompatCheck(String permission) {
        return androidx.core.content.ContextCompat.checkSelfPermission(this, permission)
            == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    private void enqueueTrackingEvent(String eventType, String reason, String source) {
        JSONObject event = new JSONObject();
        try {
            event.put("session_id", sessionId);
            event.put("device_event_id",
                eventType.equals("MANUALLY_STOPPED")
    ? sessionId + "-MANUALLY_STOPPED"
    : sessionId + "-" + eventType + "-" + System.currentTimeMillis());
            event.put("event_type", eventType);
            event.put("reason", reason);
            event.put("source", source);
            event.put("classification", "confirmed");
            event.put("device_timestamp", new java.util.Date().toInstant().toString());
            if (lastAcceptedLocation != null) {
                event.put("last_known_latitude", lastAcceptedLocation.getLatitude());
                event.put("last_known_longitude", lastAcceptedLocation.getLongitude());
            }
            event.put("last_gps_point_at",
                lastGpsCapturedAt > 0
                    ? new java.util.Date(lastGpsCapturedAt).toInstant().toString()
                    : JSONObject.NULL);
            event.put("last_heartbeat_at",
                new java.util.Date().toInstant().toString());
        } catch (Exception error) {
            return;
        }
        queueDb.enqueueEvent(event);
    }

    private int postJson(String endpoint, String body, String token) throws Exception {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(endpoint).openConnection();
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setDoOutput(true);
            byte[] data = body.getBytes(StandardCharsets.UTF_8);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(data);
            }
            int code = connection.getResponseCode();
            InputStream responseStream = code >= 400
                ? connection.getErrorStream()
                : connection.getInputStream();
            if (responseStream != null) {
                try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(responseStream, StandardCharsets.UTF_8)
                )) {
                    while (reader.readLine() != null) {
                    }
                }
            }
            return code;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    public static void updateAuthTokens(
    Context context,
    String newAccessToken,
    String newRefreshToken
) {
    if (newAccessToken == null || newAccessToken.trim().isEmpty()) {
        return;
    }

    SharedPreferences prefs = context.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE
    );

    SharedPreferences.Editor editor = prefs.edit()
        .putString("access_token", newAccessToken);

    if (newRefreshToken != null && !newRefreshToken.trim().isEmpty()) {
        editor.putString("refresh_token", newRefreshToken);
    }

    editor.apply();

    FieldTrackingService service = runningService;

    if (service != null) {
        service.accessToken = newAccessToken;

        if (newRefreshToken != null && !newRefreshToken.trim().isEmpty()) {
            service.refreshToken = newRefreshToken;
        }
    }
}

    private boolean refreshAccessToken() {
        if (refreshToken == null || refreshToken.isEmpty()) return false;
        HttpURLConnection connection = null;
        try {
            JSONObject body = new JSONObject();
            body.put("refreshToken", refreshToken);
            connection = (HttpURLConnection) new URL(
                getApiUrl("/auth/refresh")
            ).openConnection();
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setDoOutput(true);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) {
                return false;
            }
            String rotatedCookie = connection.getHeaderField("Set-Cookie");
            if (rotatedCookie != null) {
                URL apiUrl = new URL(apiBaseUrl);
                String origin = apiUrl.getProtocol() + "://" + apiUrl.getAuthority();
                CookieManager cookieManager = CookieManager.getInstance();
                cookieManager.setCookie(origin, rotatedCookie);
                cookieManager.flush();
            }
            JSONObject response;
            try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)
            )) {
                StringBuilder content = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) content.append(line);
                response = new JSONObject(content.toString());
            }
            JSONObject data = response.optJSONObject("data");
            if (data == null) return false;
            String nextAccessToken = data.optString("accessToken", "");
            String nextRefreshToken = data.optString("refreshToken", "");
            if (nextAccessToken.isEmpty() || nextRefreshToken.isEmpty()) return false;
            accessToken = nextAccessToken;
            refreshToken = nextRefreshToken;
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
                .putString("access_token", accessToken)
                .putString("refresh_token", refreshToken)
                .apply();
            return true;
        } catch (Exception error) {
            android.util.Log.e("FieldTracking", "Access token refresh failed.", error);
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String getApiUrl(String path) {
        String base = apiBaseUrl.replaceAll("/+$", "");
        return base.matches("(?i).*/api$")
            ? base + path
            : base + "/api" + path;
    }

    private void scheduleRetry() {
        retryAttempts = Math.min(retryAttempts + 1, 8);
        long delaySeconds = Math.min(300, 1L << retryAttempts);
        retryAtMillis = System.currentTimeMillis() + delaySeconds * 1000;
        queueExecutor.schedule(this::flushQueue, delaySeconds, java.util.concurrent.TimeUnit.SECONDS);
    }

public void flushBeforeStop(FlushCallback callback) {
    mainHandler.post(() -> {
stoppingForFlush = true;
manualStopInProgress = false;

pauseLocationUpdates();

try {
    locationPersistenceExecutor.execute(() -> {
        queueExecutor.execute(() -> {
            enqueueTrackingEvent(
                "MANUALLY_STOPPED",
                "Employee stopped tracking",
                "android"
            );

            flushQueueFully(callback);
        });
    });
} catch (RuntimeException error) {
    android.util.Log.e(
        "FieldTracking",
        "Unable to wait for pending GPS persistence before stop.",
        error
    );

    resumeLocationUpdates();
    callback.onComplete(false);
}
    });
}
private void flushQueueFully(FlushCallback callback) {
    try {
        while (true) {
            // First upload all pending GPS points.
            List<FieldTrackingQueueDb.QueueItem> batch =
                queueDb.getBatch(UPLOAD_BATCH_SIZE);

            if (!batch.isEmpty()) {
                if (!uploadBatch(batch)) {
                    mainHandler.post(() -> {
                        resumeLocationUpdates();
                        callback.onComplete(false);
                    });
                    return;
                }

                queueDb.deleteThrough(
                    batch.get(batch.size() - 1).id
                );

                continue;
            }

            // Then upload all pending tracking events.
            if (!flushQueuedEvents()) {
                mainHandler.post(() -> {
                    resumeLocationUpdates();
                    callback.onComplete(false);
                });
                return;
            }

            // Confirm both queues are empty before allowing stop.
            List<FieldTrackingQueueDb.QueueItem> remainingGps =
                queueDb.getBatch(1);

            List<FieldTrackingQueueDb.QueueItem> remainingEvents =
                queueDb.getEventBatch(1);

if (remainingGps.isEmpty() && remainingEvents.isEmpty()) {
    lastSuccessfulSyncAt = System.currentTimeMillis();
    manualStopInProgress = true;

    mainHandler.post(() -> callback.onComplete(true));
    return;
}
        }
    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "Unable to flush tracking queues before stopping.",
            error
        );

        mainHandler.post(() -> {
            resumeLocationUpdates();
            callback.onComplete(false);
        });
    }
}

    public void resumeLocationUpdates() {
        stoppingForFlush = false;
manualStopInProgress = false;
        if (queueDb.getCount() >= MAX_QUEUED_POINTS) {
            pauseForFullQueue();
            return;
        }
queueAtCapacity = false;

lastLocationCallbackElapsedRealtime =
    SystemClock.elapsedRealtime();

registerLocationUpdates();
startLocationWatchdog();

updateNotification(false);
    }

    public static void flushRunningService(FlushCallback callback) {
        FieldTrackingService service = runningService;
        if (service == null) {
            callback.onComplete(false);
            return;
        }
        service.flushBeforeStop(callback);
    }

    public static void resumeRunningService() {
        FieldTrackingService service = runningService;
        if (service != null) service.resumeLocationUpdates();
    }

    private Notification buildNotification(boolean paused) {
        PendingIntent openApp = PendingIntent.getActivity(
            this, 0,
            new Intent(this, MainActivity.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Rockstar Field Tracking")
            .setContentText(paused
                ? "Tracking paused: offline location queue is full"
                : "GPS tracking is active")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentIntent(openApp)
            .setOngoing(true)
            .build();
    }

    private void updateNotification(boolean paused) {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager != null) manager.notify(1001, buildNotification(paused));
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


private PendingIntent getTrackingRestartPendingIntent() {
    Intent intent = new Intent(
        this,
        FieldTrackingBootReceiver.class
    );

    intent.setAction(
        FieldTrackingBootReceiver.ACTION_RESTART_TRACKING
    );

    return PendingIntent.getBroadcast(
        this,
        2048,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
    );
}

private void scheduleTrackingRecovery() {
    try {
        SharedPreferences prefs =
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE);

        int savedSessionId = prefs.getInt("session_id", 0);
        String savedApiBaseUrl = prefs.getString("api_base_url", null);
        String savedAccessToken = prefs.getString("access_token", null);

        if (!prefs.getBoolean("tracking_enabled", false)) {
    recordLifecycleDiagnostic(
        this,
        "RECOVERY_SKIPPED",
        "Tracking was manually disabled"
    );
    return;
}

        // No saved active session: do not restart tracking.
        if (savedSessionId <= 0
                || savedApiBaseUrl == null
                || savedApiBaseUrl.trim().isEmpty()
                || savedAccessToken == null
                || savedAccessToken.trim().isEmpty()) {

            recordLifecycleDiagnostic(
                this,
                "RECOVERY_SKIPPED",
                "Active session credentials are missing"
            );
            return;
        }

        AlarmManager alarmManager =
            (AlarmManager) getSystemService(Context.ALARM_SERVICE);

        if (alarmManager == null) {
            recordLifecycleDiagnostic(
                this,
                "RECOVERY_FAILED",
                "AlarmManager unavailable"
            );
            return;
        }

        PendingIntent pendingIntent =
            getTrackingRestartPendingIntent();

        long triggerAt =
            SystemClock.elapsedRealtime() + 10000L;

        boolean exactAlarmAllowed = true;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            exactAlarmAllowed = alarmManager.canScheduleExactAlarms();
        }

        if (exactAlarmAllowed) {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                triggerAt,
                pendingIntent
            );

            recordLifecycleDiagnostic(
                this,
                "RECOVERY_ALARM_SCHEDULED",
                "Exact recovery alarm scheduled after 10 seconds"
            );

        } else {
            // Fallback for phones without exact-alarm permission.
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                triggerAt,
                pendingIntent
            );

            recordLifecycleDiagnostic(
                this,
                "RECOVERY_ALARM_FALLBACK",
                "Inexact recovery alarm scheduled after 10 seconds"
            );
        }

        android.util.Log.i(
            "FieldTracking",
            "Tracking recovery alarm scheduled. Exact=" + exactAlarmAllowed
        );

    } catch (Exception error) {
        recordLifecycleDiagnostic(
            this,
            "RECOVERY_FAILED",
            error.getClass().getSimpleName() + ": " + error.getMessage()
        );

        android.util.Log.e(
            "FieldTracking",
            "Unable to schedule tracking recovery.",
            error
        );
    }
}


public static void cancelTrackingRecovery(Context context) {
    if (context == null) return;

    try {
        Context appContext = context.getApplicationContext();

        AlarmManager alarmManager =
            (AlarmManager) appContext.getSystemService(Context.ALARM_SERVICE);

        Intent intent = new Intent(
            appContext,
            FieldTrackingBootReceiver.class
        );

        intent.setAction(
            FieldTrackingBootReceiver.ACTION_RESTART_TRACKING
        );

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            appContext,
            2048,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        if (alarmManager != null) {
            alarmManager.cancel(pendingIntent);
        }

        pendingIntent.cancel();

        recordLifecycleDiagnostic(
            appContext,
            "RECOVERY_ALARM_CANCELLED",
            "Tracking recovery alarm cancelled"
        );

    } catch (Exception error) {
        android.util.Log.e(
            "FieldTracking",
            "Unable to cancel tracking recovery alarm.",
            error
        );
    }
}

private void cancelTrackingRecovery() {
    cancelTrackingRecovery(this);
}



@Override
public void onTaskRemoved(Intent rootIntent) {

    boolean enabled = isTrackingEnabled(this);

    recordLifecycleDiagnostic(
        this,
        "TASK_REMOVED",
        "Recent Apps task removed; trackingEnabled=" + enabled
    );

    if (enabled && sessionId > 0) {

        android.util.Log.w(
            "FieldTracking",
            "Recent Apps task removed. Scheduling recovery."
        );

        scheduleTrackingRecovery();

    } else {
        cancelTrackingRecovery();
    }

    super.onTaskRemoved(rootIntent);
}

    @Override
    public void onDestroy() {
                recordLifecycleDiagnostic(
            this,
            "SERVICE_DESTROYED",
            "manualStop=" + manualStopInProgress
                + ", sessionId=" + sessionId
        );
       if (!manualStopInProgress) {
    enqueueTrackingEvent(
        "SERVICE_STOPPED",
        "Tracking foreground service stopped",
        "android"
    );
}

mainHandler.removeCallbacks(locationWatchdog);

pauseLocationUpdates();

releaseTrackingWakeLock();

if (locationManager != null) {
    locationManager.removeUpdates(this);
}

serviceDestroyed = true;

if (runningService == this) {
    runningService = null;
}

// Pending GPS persistence tasks are allowed to finish.
locationPersistenceExecutor.shutdown();

queueExecutor.shutdown();

if (locationThread != null) {
    locationThread.quitSafely();
    locationThread = null;
}

if (!manualStopInProgress
        && sessionId > 0
        && isTrackingEnabled(this)) {

    recordLifecycleDiagnostic(
        this,
        "UNEXPECTED_DESTROY_RECOVERY",
        "Service destroyed unexpectedly; scheduling recovery"
    );

    scheduleTrackingRecovery();

} else {

    cancelTrackingRecovery();
}


super.onDestroy();
    }


    public static boolean isServiceInstanceRunning() {
        return runningService != null
            && !runningService.serviceDestroyed;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

