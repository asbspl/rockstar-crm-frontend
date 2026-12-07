package com.rockstar.crm;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

final class FieldTrackingQueueDb extends SQLiteOpenHelper {
    private static final String DATABASE_NAME = "field_tracking_queue.db";
    private static final int DATABASE_VERSION = 3;
    private static final String TABLE_NAME = "queued_points";
    private static final String EVENT_TABLE_NAME = "queued_events";

    static final class QueueItem {
        final long id;
        final String payload;

        QueueItem(long id, String payload) {
            this.id = id;
            this.payload = payload;
        }
    }

    FieldTrackingQueueDb(Context context) {
        super(context, DATABASE_NAME, null, DATABASE_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase database) {
        database.execSQL(
            "CREATE TABLE " + TABLE_NAME +
            " (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, device_point_id TEXT)"
        );
        createDevicePointIndex(database);
        createEventTable(database);
    }

    @Override
    public void onUpgrade(SQLiteDatabase database, int oldVersion, int newVersion) {
        if (oldVersion < 2) {
            database.execSQL("ALTER TABLE " + TABLE_NAME + " ADD COLUMN device_point_id TEXT");
            List<QueueItem> queuedItems = new ArrayList<>();
            try (Cursor cursor = database.rawQuery(
                "SELECT id, payload FROM " + TABLE_NAME + " ORDER BY id", null
            )) {
                while (cursor.moveToNext()) {
                    queuedItems.add(new QueueItem(cursor.getLong(0), cursor.getString(1)));
                }
            }

            Set<String> seenPointIds = new HashSet<>();
            for (QueueItem item : queuedItems) {
                try {
                    String pointId = new JSONObject(item.payload).optString("device_point_id", "");
                    if (pointId.isEmpty()) continue;
                    if (!seenPointIds.add(pointId)) {
                        database.delete(TABLE_NAME, "id = ?", new String[] { String.valueOf(item.id) });
                        continue;
                    }
                    ContentValues values = new ContentValues();
                    values.put("device_point_id", pointId);
                    database.update(
                        TABLE_NAME,
                        values,
                        "id = ?",
                        new String[] { String.valueOf(item.id) }
                    );
                } catch (Exception error) {
                    throw new IllegalStateException("Unable to migrate queued GPS point IDs.", error);
                }
            }
            createDevicePointIndex(database);
        }
        if (oldVersion < 3) createEventTable(database);
    }

    private static void createEventTable(SQLiteDatabase database) {
        database.execSQL(
            "CREATE TABLE IF NOT EXISTS " + EVENT_TABLE_NAME +
            " (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, device_event_id TEXT)"
        );
        database.execSQL(
            "CREATE UNIQUE INDEX IF NOT EXISTS queued_events_device_event_id_unique " +
            "ON " + EVENT_TABLE_NAME + "(device_event_id) " +
            "WHERE device_event_id IS NOT NULL AND device_event_id != ''"
        );
    }

    private static void createDevicePointIndex(SQLiteDatabase database) {
        database.execSQL(
            "CREATE UNIQUE INDEX IF NOT EXISTS queued_points_device_point_id_unique " +
            "ON " + TABLE_NAME + "(device_point_id) " +
            "WHERE device_point_id IS NOT NULL AND device_point_id != ''"
        );
    }

    synchronized boolean enqueue(JSONObject point, int maximumSize) {
        SQLiteDatabase database = getWritableDatabase();
        database.beginTransaction();
        try {
            String pointId = point.optString("device_point_id", "");
            if (!pointId.isEmpty()) {
                try (Cursor cursor = database.rawQuery(
                    "SELECT 1 FROM " + TABLE_NAME + " WHERE device_point_id = ? LIMIT 1",
                    new String[] { pointId }
                )) {
                    if (cursor.moveToFirst()) {
                        database.setTransactionSuccessful();
                        return true;
                    }
                }
            }

            int count;
            try (Cursor cursor = database.rawQuery(
                "SELECT COUNT(*) FROM " + TABLE_NAME, null
            )) {
                count = cursor.moveToFirst() ? cursor.getInt(0) : 0;
            }
            if (count >= maximumSize) return false;

            ContentValues values = new ContentValues();
            values.put("payload", point.toString());
            if (!pointId.isEmpty()) values.put("device_point_id", pointId);
            if (database.insertOrThrow(TABLE_NAME, null, values) < 0) {
                throw new IllegalStateException("The GPS point could not be queued.");
            }
            database.setTransactionSuccessful();
            return true;
        } finally {
            database.endTransaction();
        }
    }

    synchronized List<QueueItem> getBatch(int maximumSize) {
        List<QueueItem> items = new ArrayList<>();
        try (Cursor cursor = getReadableDatabase().rawQuery(
            "SELECT id, payload FROM " + TABLE_NAME + " ORDER BY id LIMIT ?",
            new String[] { String.valueOf(maximumSize) }
        )) {
            while (cursor.moveToNext()) {
                items.add(new QueueItem(cursor.getLong(0), cursor.getString(1)));
            }
        }
        return items;
    }

    synchronized int getCount() {
        try (Cursor cursor = getReadableDatabase().rawQuery(
            "SELECT COUNT(*) FROM " + TABLE_NAME, null
        )) {
            return cursor.moveToFirst() ? cursor.getInt(0) : 0;
        }
    }

    synchronized void deleteThrough(long id) {
        getWritableDatabase().delete(TABLE_NAME, "id <= ?", new String[] { String.valueOf(id) });
    }

    synchronized boolean enqueueEvent(JSONObject event) {
        SQLiteDatabase database = getWritableDatabase();
        String eventId = event.optString("device_event_id", "");
        ContentValues values = new ContentValues();
        values.put("payload", event.toString());
        if (!eventId.isEmpty()) values.put("device_event_id", eventId);
        long result = database.insertWithOnConflict(
            "queued_events", null, values,
            !eventId.isEmpty() ? SQLiteDatabase.CONFLICT_IGNORE : SQLiteDatabase.CONFLICT_NONE
        );
        return result != -1;
    }

    synchronized List<QueueItem> getEventBatch(int maximumSize) {
        List<QueueItem> items = new ArrayList<>();
        try (Cursor cursor = getReadableDatabase().rawQuery(
            "SELECT id, payload FROM queued_events ORDER BY id LIMIT ?",
            new String[] { String.valueOf(maximumSize) }
        )) {
            while (cursor.moveToNext()) {
                items.add(new QueueItem(cursor.getLong(0), cursor.getString(1)));
            }
        }
        return items;
    }

    synchronized void deleteEventsThrough(long id) {
        getWritableDatabase().delete("queued_events", "id <= ?", new String[] { String.valueOf(id) });
    }
}
