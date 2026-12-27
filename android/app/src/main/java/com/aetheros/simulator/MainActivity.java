package com.aetheros.simulator;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ExternalPetPlugin.class);
        registerPlugin(AmsgUnifiedPushPlugin.class);
        super.onCreate(savedInstanceState);
        hideSystemNavigation();
    }

    @Override public void onResume() {
        super.onResume();
        hideSystemNavigation();
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemNavigation();
    }

    /** 手机模拟器要自己接管底部手势区：隐藏 Android 系统导航条，避免它压缩页面高度。 */
    private void hideSystemNavigation() {
        try {
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller == null) return;
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.navigationBars());
        } catch (Throwable ignored) {
            // 不同厂商 ROM 的系统栏实现不同，失败时保持系统默认，不能影响 WebView 启动。
        }
    }
}
