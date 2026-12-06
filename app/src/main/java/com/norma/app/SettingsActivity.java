package com.norma.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

public class SettingsActivity extends Activity {

    private SharedPreferences prefs;
    private RadioGroup group;
    private Switch speak;
    private Switch notify;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("norma", MODE_PRIVATE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(22), dp(28), dp(22), dp(22));
        root.setBackgroundColor(0xFFFAFAF7);

        TextView title = new TextView(this);
        title.setText("月痕设置");
        title.setTextSize(24);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        title.setTextColor(0xFF222222);
        root.addView(title);

        TextView sub1 = new TextView(this);
        sub1.setText("定位频率（后台自动上报，用于天气、地点判断）");
        sub1.setTextSize(13);
        sub1.setTextColor(0xFF777777);
        sub1.setPadding(0, dp(18), 0, dp(6));
        root.addView(sub1);

        group = new RadioGroup(this);
        group.setOrientation(RadioGroup.VERTICAL);
        addOption(group, 60, "省电 · 60 分钟一次 / 移动 800 米补报");
        addOption(group, 30, "标准 · 30 分钟一次 / 移动 300 米补报");
        addOption(group, 15, "高频 · 15 分钟一次 / 移动 200 米补报");
        addOption(group, 0, "关闭定位上报（只在我打开 App 时用一次）");
        root.addView(group);

        TextView sub2 = new TextView(this);
        sub2.setText("提醒方式");
        sub2.setTextSize(13);
        sub2.setTextColor(0xFF777777);
        sub2.setPadding(0, dp(18), 0, dp(4));
        root.addView(sub2);

        speak = new Switch(this);
        speak.setText("自动朗读月痕的消息");
        speak.setTextSize(15);
        speak.setChecked(prefs.getBoolean("speak_enabled", true));
        root.addView(speak);

        notify = new Switch(this);
        notify.setText("后台弹出通知");
        notify.setTextSize(15);
        notify.setChecked(prefs.getBoolean("notify_enabled", true));
        root.addView(notify);

        Button save = new Button(this);
        save.setText("保存");
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48));
        lp.topMargin = dp(26);
        save.setLayoutParams(lp);
        save.setOnClickListener(v -> save());
        root.addView(save);

        TextView hint = new TextView(this);
        hint.setText("小提示：要让定位在后台稳定工作，还需要在系统设置里给月痕「允许后台运行」和「不省电优化」。");
        hint.setTextSize(12);
        hint.setTextColor(0xFF999999);
        hint.setPadding(0, dp(18), 0, 0);
        root.addView(hint);

        setContentView(root);
        int current = prefs.getInt("loc_interval_min", 30);
        for (int i = 0; i < group.getChildCount(); i++) {
            RadioButton rb = (RadioButton) group.getChildAt(i);
            if (rb.getId() == current) rb.setChecked(true);
        }
    }

    private void addOption(RadioGroup parent, int minutes, String text) {
        RadioButton rb = new RadioButton(this);
        rb.setId(minutes);
        rb.setText(text);
        rb.setTextSize(15);
        parent.addView(rb);
    }

    private void save() {
        int minutes = group.getCheckedRadioButtonId();
        int distance = minutes >= 60 ? 800 : (minutes >= 30 ? 300 : 200);
        prefs.edit()
                .putInt("loc_interval_min", minutes)
                .putInt("loc_distance_m", distance)
                .putBoolean("speak_enabled", speak.isChecked())
                .putBoolean("notify_enabled", notify.isChecked())
                .apply();

        Intent svc = new Intent(this, LocationService.class);
        if (minutes > 0) {
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
            else startService(svc);
        } else {
            stopService(svc);
        }
        Toast.makeText(this, "已保存", Toast.LENGTH_SHORT).show();
        finish();
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }
}
