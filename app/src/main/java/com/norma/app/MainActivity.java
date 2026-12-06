package com.norma.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

public class MainActivity extends Activity {

    static final String HOME = "https://norma.fanyiwww.com/";
    static volatile boolean appVisible = false;

    private WebView web;
    private SpeechBridge bridge;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("norma", MODE_PRIVATE);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        TextView gear = new TextView(this);
        gear.setText("⚙");
        gear.setTextSize(22);
        gear.setTextColor(0xCC555555);
        gear.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(40), dp(40), Gravity.END | Gravity.BOTTOM);
        lp.setMargins(0, 0, dp(10), dp(10));
        root.addView(gear, lp);
        gear.setOnClickListener(v -> startActivity(new Intent(this, SettingsActivity.class)));

        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " NormaApp/1.4");

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        bridge = new SpeechBridge(this, web);
        web.addJavascriptInterface(bridge, "NormaSpeech");
        web.addJavascriptInterface(this, "NormaApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                injectShim(view);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                saveCookie();
                injectShim(view);
            }
        });

        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin,
                                                           android.webkit.GeolocationPermissions.Callback callback) {
                callback.invoke(origin, true, false);
            }
        });

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(HOME);
        }

        askPermissions();
        startService(new Intent(this, SyncService.class));
        startLocationIfEnabled();
    }

    private void askPermissions() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, 2);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == 2 && results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            if (Build.VERSION.SDK_INT >= 29
                    && checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 3);
            }
            startLocationIfEnabled();
        }
    }

    private void startLocationIfEnabled() {
        if (prefs.getInt("loc_interval_min", 30) <= 0) return;
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
        Intent svc = new Intent(this, LocationService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
            else startService(svc);
        } catch (Exception ignored) {
        }
    }

    // 网页里的 speechSynthesis 在 WebView 里不存在：注入同名引擎，把朗读交给原生 NormaSpeech
    private static final String SHIM = "(function(){"
            + "if(window.__normaSpeechShim)return;"
            + "window.__normaSpeechShim=true;"
            + "function U(t){this.text=t||'';this.lang='';this.rate=1;this.pitch=1;this.volume=1;this.voice=null;this.onend=null;this.onerror=null;this.onstart=null;}"
            + "var pend={};var seq=0;"
            + "window.__normaSpeechDone=function(token,ok){var u=pend[token];if(!u)return;delete pend[token];try{if(ok){if(u.onend)u.onend({type:'end'});}else{if(u.onerror)u.onerror({error:'synthesis-failed'});}}catch(e){}};"
            + "window.__normaSpeechCancelled=function(){pend={};};"
            + "var engine={speaking:false,paused:false,pending:false,onvoiceschanged:null,"
            + "getVoices:function(){return[{name:'\u8bfa\u739b',lang:'zh-CN',voiceURI:'norma-cloud',localService:false,default:true}];},"
            + "addEventListener:function(){},removeEventListener:function(){},dispatchEvent:function(){return true;},"
            + "speak:function(u){var token='n'+(++seq);pend[token]=u;try{NormaSpeech.speak(token,String(u.text||''),Number(u.rate)||1);}catch(e){window.__normaSpeechDone(token,false);}},"
            + "cancel:function(){pend={};try{NormaSpeech.cancel();}catch(e){}},"
            + "pause:function(){this.paused=true;},resume:function(){this.paused=false;}};"
            + "try{Object.defineProperty(window,'speechSynthesis',{value:engine,configurable:true,writable:true});}catch(e){window.speechSynthesis=engine;}"
            + "window.SpeechSynthesisUtterance=U;"
            + "})();";

    private void injectShim(WebView view) {
        try {
            view.evaluateJavascript(SHIM, null);
        } catch (Exception ignored) {
        }
    }

    private void saveCookie() {
        String c = CookieManager.getInstance().getCookie(HOME);
        if (c != null && !c.isEmpty()) {
            prefs.edit().putString("cookie", c).apply();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        appVisible = true;
        saveCookie();
    }

    @Override
    protected void onPause() {
        appVisible = false;
        super.onPause();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (bridge != null) bridge.shutdown();
        super.onDestroy();
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    // 网页设置页的「定位」卡片通过这个桥读写 App 的定位频率
    @JavascriptInterface
    public int getLocationTier() {
        return prefs.getInt("loc_interval_min", 30);
    }

    @JavascriptInterface
    public void setLocationTier(int minutes) {
        final int m = (minutes == 60 || minutes == 30 || minutes == 15 || minutes == 0) ? minutes : 30;
        int distance = m >= 60 ? 800 : (m >= 30 ? 300 : 200);
        prefs.edit().putInt("loc_interval_min", m).putInt("loc_distance_m", distance).apply();
        runOnUiThread(() -> {
            Intent svc = new Intent(this, LocationService.class);
            if (m <= 0) {
                stopService(svc);
                return;
            }
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
            try {
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
                else startService(svc);
            } catch (Exception ignored) {
            }
        });
    }

    @JavascriptInterface
    public void openAppSettings() {
        runOnUiThread(() -> startActivity(new Intent(this, SettingsActivity.class)));
    }
}
