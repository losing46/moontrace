package com.norma.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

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
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * 网页里的 speechSynthesis 在 Android WebView 里不存在，
 * 这里用一个 JS 桥把页面上的“朗读”接到手机这边。
 *
 * 网页会把一段回复按句子切成若干段。以前每段都单独请求一次云端语音、
 * 单独播放，段与段之间容易互相打断、听起来像“重新读”。
 * 现在改成：网页送来的段先攒进队列，停顿一下合并成整段，再一次合成、按顺序播放。
 */
public class SpeechBridge {

    private static final String TAG = "NormaSpeech";
    private static final String BASE = "https://norma.fanyiwww.com";

    private final Context ctx;
    private final WebView web;

    private MediaPlayer player;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private volatile CountDownLatch ttsLatch;

    private final ArrayDeque<String> queue = new ArrayDeque<>();
    private volatile boolean running = true;
    private Thread worker;
    private volatile CountDownLatch playLatch;
    private volatile int gen = 0;

    // 网页正在朗读时 busy=true，后台轮询服务据此不再重复念同一条
    private static volatile boolean busy = false;
    private final Handler main = new Handler(Looper.getMainLooper());

    public static boolean isBusy() {
        return busy;
    }

    SpeechBridge(Context ctx, WebView web) {
        this.ctx = ctx;
        this.web = web;

        tts = new TextToSpeech(ctx, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { }
                    @Override public void onDone(String utteranceId) { countDownTts(); }
                    @Override public void onError(String utteranceId) { countDownTts(); }
                });
            }
        });

        worker = new Thread(this::loop, "norma-speech");
        worker.start();
    }

    private void countDownTts() {
        CountDownLatch latch = ttsLatch;
        if (latch != null) latch.countDown();
    }

    // 网页送来的每一段：入队后立刻回执，让页面继续把后面的句子送过来
    @JavascriptInterface
    public void speak(String token, String text, float rate) {
        String t = text == null ? "" : text.trim();
        if (!t.isEmpty()) {
            busy = true;
            synchronized (queue) {
                queue.addLast(t);
                queue.notifyAll();
            }
        }
        done(token, true);
    }

    @JavascriptInterface
    public void cancel() {
        gen += 1;
        busy = false;
        synchronized (queue) {
            queue.clear();
        }
        stopPlayback();
        CountDownLatch latch = playLatch;
        if (latch != null) latch.countDown();
        if (tts != null) tts.stop();
        eval("window.__normaSpeechCancelled && window.__normaSpeechCancelled()");
    }

    @JavascriptInterface
    public boolean speaking() {
        return player != null;
    }

    private void loop() {
        while (running) {
            synchronized (queue) {
                if (queue.isEmpty()) {
                    busy = false;
                    try {
                        queue.wait(500);
                    } catch (InterruptedException e) {
                        return;
                    }
                    continue;
                }
            }
            // 给同一段回复的后续句子一点时间入队，合并后再合成，避免一句一次请求
            try {
                Thread.sleep(350);
            } catch (InterruptedException e) {
                return;
            }
            StringBuilder sb = new StringBuilder();
            synchronized (queue) {
                while (!queue.isEmpty() && sb.length() < 600) {
                    if (sb.length() > 0) sb.append('。');
                    sb.append(queue.pollFirst());
                }
            }
            String text = sb.toString().trim();
            if (text.isEmpty()) continue;
            final int g = gen;
            try {
                speakOne(text, g);
            } catch (Exception e) {
                Log.w(TAG, "speak block failed: " + e.getMessage());
            }
        }
    }

    private void speakOne(String text, int g) {
        File f = fetchTts(text);
        if (g != gen) return;
        if (f != null) {
            playBlocking(f, g);
            return;
        }
        speakDeviceBlocking(text, g);
    }

    private void playBlocking(File f, int g) {
        if (g != gen) return;
        final CountDownLatch done = new CountDownLatch(1);
        playLatch = done;
        try {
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
                done.countDown();
            });
            player.setOnErrorListener((mp, what, extra) -> {
                mp.release();
                if (player == mp) player = null;
                done.countDown();
                return true;
            });
            player.start();
            done.await(120, TimeUnit.SECONDS);
        } catch (Exception e) {
            Log.w(TAG, "play failed: " + e.getMessage());
            if (player != null) {
                player.release();
                player = null;
            }
        } finally {
            if (playLatch == done) playLatch = null;
            if (g != gen) stopPlayback();
        }
    }

    private void speakDeviceBlocking(String text, int g) {
        if (!ttsReady || tts == null) {
            Log.w(TAG, "no device tts");
            return;
        }
        if (g != gen) return;
        try {
            CountDownLatch latch = new CountDownLatch(1);
            ttsLatch = latch;
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "norma-" + System.currentTimeMillis());
            latch.await(120, TimeUnit.SECONDS);
        } catch (Exception e) {
            Log.w(TAG, "device tts failed: " + e.getMessage());
        } finally {
            ttsLatch = null;
        }
    }

    private void done(String token, boolean ok) {
        if (token == null) return;
        eval("window.__normaSpeechDone && window.__normaSpeechDone('" + token + "'," + ok + ")");
    }

    private void eval(String js) {
        // WebView 只能在主线程调用；speak() 跑在 JavaScript 桥线程，必须转回主线程，
        // 否则 __normaSpeechDone 永远送不到网页，页面送完第一句就停住。
        try {
            main.post(() -> {
                try {
                    web.evaluateJavascript(js, null);
                } catch (Exception e) {
                    Log.w(TAG, "eval failed: " + e.getMessage());
                }
            });
        } catch (Exception e) {
            Log.w(TAG, "eval post failed: " + e.getMessage());
        }
    }

    private void stopPlayback() {
        if (player != null) {
            try {
                player.stop();
            } catch (Exception ignored) {
            }
            try {
                player.release();
            } catch (Exception ignored) {
            }
            player = null;
        }
        CountDownLatch latch = playLatch;
        if (latch != null) latch.countDown();
    }

    private File fetchTts(String text) {
        HttpURLConnection conn = null;
        try {
            String cookie = CookieManager.getInstance().getCookie(BASE);
            if (cookie == null) cookie = "";
            URL url = new URL(BASE + "/api/tts");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(30000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Cookie", cookie);
            JSONObject body = new JSONObject();
            body.put("text", text);
            body.put("speed", 1.0);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.toString().getBytes("UTF-8"));
            }
            if (conn.getResponseCode() != 200) return null;
            byte[] buf = readAll(conn.getInputStream());
            if (buf.length < 1000) return null;
            File out = new File(ctx.getCacheDir(), "speech.mp3");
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

    private byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }

    void shutdown() {
        running = false;
        synchronized (queue) {
            queue.clear();
            queue.notifyAll();
        }
        stopPlayback();
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
    }
}
