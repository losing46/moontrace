package com.norma.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayDeque;
import java.util.Locale;

public class SyncService extends Service {

    private static final String TAG = "NormaSync";
    private static final String BASE = "https://norma.fanyiwww.com";
    private static final String CH_MSG = "norma_messages";
    private static final String CH_SVC = "norma_service";
    private static final int NOTI_SVC = 1;

    private SharedPreferences prefs;
    private volatile boolean running = true;
    private Thread worker;
    private MediaPlayer player;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private volatile boolean playing = false;
    private final ArrayDeque<String> speechQueue = new ArrayDeque<>();

    @Override
    public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences("norma", MODE_PRIVATE);
        createChannels();
        startForegroundCompat("月痕正在后台同步");

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { }
                    @Override public void onDone(String utteranceId) { playing = false; speakNext(); }
                    @Override public void onError(String utteranceId) { playing = false; speakNext(); }
                });
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (worker == null) {
            worker = new Thread(this::loop, "norma-sync");
            worker.start();
        }
        return START_STICKY;
    }

    private void startForegroundCompat(String text) {
        Notification n = serviceNotification(text);
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTI_SVC, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTI_SVC, n);
        }
    }

    private void createChannels() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel msg = new NotificationChannel(CH_MSG, "月痕消息", NotificationManager.IMPORTANCE_HIGH);
        msg.setDescription("月痕发来的消息");
        msg.setShowBadge(true);
        msg.enableVibration(true);
        msg.setSound(null, null);
        nm.createNotificationChannel(msg);

        NotificationChannel svc = new NotificationChannel(CH_SVC, "月痕后台服务", NotificationManager.IMPORTANCE_LOW);
        svc.setDescription("保持与云端的连接");
        svc.setShowBadge(false);
        nm.createNotificationChannel(svc);
    }

    private Notification serviceNotification(String text) {
        Notification.Builder b = new Notification.Builder(this, CH_SVC);
        return b.setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("月痕")
                .setContentText(text)
                .setOngoing(true)
                .setPriority(Notification.PRIORITY_LOW)
                .build();
    }

    private void loop() {
        while (running) {
            try {
                poll();
            } catch (Exception e) {
                Log.w(TAG, "poll failed: " + e.getMessage());
            }
            try {
                Thread.sleep(30000);
            } catch (InterruptedException e) {
                break;
            }
        }
    }

    private void poll() {
        String cookie = prefs.getString("cookie", "");
        if (cookie.isEmpty()) {
            return;
        }
        JSONObject res = httpJson(BASE + "/api/messages?limit=50", cookie);
        if (res == null) return;
        JSONArray msgs = res.optJSONArray("messages");
        if (msgs == null || msgs.length() == 0) return;

        String lastId = prefs.getString("lastMsgId", "");
        if (lastId.isEmpty()) {
            prefs.edit().putString("lastMsgId", idOf(msgs.optJSONObject(msgs.length() - 1))).apply();
            return;
        }

        int start = -1;
        for (int i = 0; i < msgs.length(); i++) {
            if (idOf(msgs.optJSONObject(i)).equals(lastId)) {
                start = i;
                break;
            }
        }

        boolean visible = MainActivity.appVisible;
        boolean speakOn = prefs.getBoolean("speak_enabled", true);
        boolean notifyOn = prefs.getBoolean("notify_enabled", true);

        for (int i = start + 1; i < msgs.length(); i++) {
            JSONObject m = msgs.optJSONObject(i);
            if (m == null) continue;
            if ("user".equals(m.optString("role", ""))) continue;
            String text = m.optString("content", "").trim();
            if (text.isEmpty()) continue;

            JSONObject meta = m.optJSONObject("meta");
            boolean proactive = meta != null && "proactive".equals(meta.optString("mode", ""));

            // 网页在前台时它自己会朗读聊天回复，这里跳过，避免一段话念两遍；
            // 网页正在念（比如刚熄屏/切走，句子还没念完）时也不能重复念；
            // 主动消息网页只弹不念，交给 App 念。
            if (!proactive && (visible || SpeechBridge.isBusy())) continue;

            if (!visible && notifyOn) notifyMessage(idOf(m), text);
            if (speakOn) speechQueue.addLast(text);
        }
        prefs.edit().putString("lastMsgId", idOf(msgs.optJSONObject(msgs.length() - 1))).apply();
        speakNext();
    }

    private String idOf(JSONObject m) {
        if (m == null) return "";
        return m.optString("id", m.optString("createdAt", ""));
    }

    private void notifyMessage(String msgId, String text) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder b = new Notification.Builder(this, CH_MSG)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("月痕")
                .setContentText(text.length() > 80 ? text.substring(0, 80) + "…" : text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .setPriority(Notification.PRIORITY_HIGH)
                .setCategory(Notification.CATEGORY_MESSAGE);

        // 熄屏时用全屏提醒（首次需要系统里手动允许）
        if (Build.VERSION.SDK_INT >= 29) {
            PowerManager pm = getSystemService(PowerManager.class);
            if (pm != null && !pm.isInteractive()) {
                b.setFullScreenIntent(pi, true);
            }
        }
        int id = Math.abs(msgId.hashCode() % 100000) + 10;
        nm.notify(id, b.build());
    }

    private synchronized void speakNext() {
        if (playing) return;
        if (speechQueue.isEmpty()) return;
        String text = speechQueue.pollFirst();
        if (text == null) return;

        File audio = fetchTts(text);
        if (audio != null) {
            playFile(audio);
            return;
        }
        if (ttsReady && tts != null) {
            playing = true;
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "norma-" + SystemClock.elapsedRealtime());
            return;
        }
        playing = false;
        speakNext();
    }

    private void playFile(File f) {
        try {
            if (player != null) {
                player.release();
                player = null;
            }
            playing = true;
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            player.setDataSource(f.getAbsolutePath());
            player.prepare();
            player.setOnCompletionListener(mp -> {
                mp.release();
                if (player == mp) player = null;
                playing = false;
                speakNext();
            });
            player.setOnErrorListener((mp, what, extra) -> {
                mp.release();
                if (player == mp) player = null;
                playing = false;
                speakNext();
                return true;
            });
            player.start();
        } catch (Exception e) {
            Log.w(TAG, "play failed: " + e.getMessage());
            if (player != null) {
                player.release();
                player = null;
            }
            playing = false;
            speakNext();
        }
    }

    private File fetchTts(String text) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(BASE + "/api/tts");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(20000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Cookie", prefs.getString("cookie", ""));
            JSONObject body = new JSONObject();
            body.put("text", text);
            body.put("speed", 1.0);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.toString().getBytes("UTF-8"));
            }
            if (conn.getResponseCode() != 200) return null;
            byte[] buf = readAll(conn.getInputStream());
            if (buf.length < 1000) return null;
            File out = new File(getCacheDir(), "norma_tts.wav");
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(buf);
            }
            return out;
        } catch (Exception e) {
            Log.w(TAG, "tts fetch failed: " + e.getMessage());
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private JSONObject httpJson(String urlStr, String cookie) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(15000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Cookie", cookie);
            int code = conn.getResponseCode();
            if (code == 401 || code == 403) {
                Log.w(TAG, "session expired");
                return null;
            }
            if (code != 200) return null;
            return new JSONObject(new String(readAll(conn.getInputStream()), "UTF-8"));
        } catch (Exception e) {
            Log.w(TAG, "http failed: " + e.getMessage());
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }

    @Override
    public void onDestroy() {
        running = false;
        if (player != null) {
            player.release();
            player = null;
        }
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
