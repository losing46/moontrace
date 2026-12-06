package com.norma.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * 后台定位：按设置里的频率把位置上报给云端月痕。
 * 默认 30 分钟一次、移动 300 米补报；设置里可切省电/高频/关闭。
 */
public class LocationService extends Service {

    private static final String TAG = "NormaLocation";
    private static final String BASE = "https://norma.fanyiwww.com";
    private static final String CH_SVC = "norma_service";
    private static final int NOTI_ID = 2;

    private LocationManager lm;
    private SharedPreferences prefs;
    private long lastReportAt = 0;

    private final LocationListener listener = new LocationListener() {
        @Override
        public void onLocationChanged(Location location) {
            report(location);
        }

        @Override
        public void onStatusChanged(String provider, int status, Bundle extras) { }

        @Override
        public void onProviderEnabled(String provider) { }

        @Override
        public void onProviderDisabled(String provider) { }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences("norma", MODE_PRIVATE);
        createChannel();
        startForegroundCompat();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        int minutes = prefs.getInt("loc_interval_min", 30);
        if (minutes <= 0) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            watch(minutes);
        } catch (SecurityException e) {
            Log.w(TAG, "no location permission: " + e.getMessage());
            stopSelf();
        }
        return START_STICKY;
    }

    private void watch(int minutes) {
        if (lm == null) lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return;
        lm.removeUpdates(listener);
        long intervalMs = minutes * 60000L;
        float minDist = prefs.getInt("loc_distance_m", 300);
        Location last = null;
        for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (lm.isProviderEnabled(p)) {
                    lm.requestLocationUpdates(p, intervalMs, minDist, listener, Looper.getMainLooper());
                    Location l = lm.getLastKnownLocation(p);
                    if (l != null && (last == null || l.getTime() > last.getTime())) last = l;
                }
            } catch (SecurityException e) {
                Log.w(TAG, "provider " + p + " denied");
            }
        }
        if (last != null) report(last);
    }

    private void report(final Location loc) {
        long now = System.currentTimeMillis();
        if (now - lastReportAt < 60_000) return; // 一分钟内不重复报
        lastReportAt = now;
        final String cookie = prefs.getString("cookie", "");
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(BASE + "/api/location");
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(15000);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                conn.setRequestProperty("Cookie", cookie);
                JSONObject body = new JSONObject();
                body.put("lat", loc.getLatitude());
                body.put("lon", loc.getLongitude());
                body.put("accuracy", loc.getAccuracy());
                body.put("timestamp", loc.getTime());
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(body.toString().getBytes("UTF-8"));
                }
                int code = conn.getResponseCode();
                Log.i(TAG, "location report " + code);
            } catch (Exception e) {
                Log.w(TAG, "report failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }, "norma-location").start();
    }

    private void createChannel() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CH_SVC, "月痕后台服务", NotificationManager.IMPORTANCE_LOW);
        ch.setDescription("保持与云端的连接");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private void startForegroundCompat() {
        Notification n = new Notification.Builder(this, CH_SVC)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("月痕")
                .setContentText("正在记录位置")
                .setOngoing(true)
                .setPriority(Notification.PRIORITY_LOW)
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTI_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        } else {
            startForeground(NOTI_ID, n);
        }
    }

    @Override
    public void onDestroy() {
        if (lm != null) {
            try {
                lm.removeUpdates(listener);
            } catch (Exception ignored) {
            }
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
