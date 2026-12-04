package com.rockstar.crm;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

final class FieldTrackingQueueDb extends SQLiteOpenHelper {
    private static final String DATABASE_NAME = "field_tracking_queue.db";
    private static final int DATABASE_VERSION = 1;
    private static final String TABLE_NAME = "queued_points";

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
            " (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL)"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase database, int oldVersion, int newVersion) {
    }

    synchronized boolean enqueue(JSONObject point, int maximumSize) {
        SQLiteDatabase database = getWritableDatabase();
        database.beginTransaction();
        try {
            int count;
            try (Cursor cursor = database.rawQuery(
                "SELECT COUNT(*) FROM " + TABLE_NAME, null
            )) {
                count = cursor.moveToFirst() ? cursor.getInt(0) : 0;
            }
            if (count >= maximumSize) return false;

            ContentValues values = new ContentValues();
            values.put("payload", point.toString());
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
}
