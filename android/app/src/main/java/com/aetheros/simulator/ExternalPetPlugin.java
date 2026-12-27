package com.aetheros.simulator;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.JSArray;
import java.util.HashSet;
import java.util.Set;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginMethod;

@CapacitorPlugin(name = "ExternalPet")
public final class ExternalPetPlugin extends Plugin {
    /** The JS resolver sends a small PNG/JPEG/WebP data URL; reject anything larger. */
    private static final int MAX_IMAGE_CHARS = 900_000;

    private boolean permitted() {
        return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(getContext());
    }
    private JSObject state() {
        JSObject result = new JSObject();
        result.put("permissionGranted", permitted());
        result.put("running", permitted() && ExternalPetService.isRunning());
        result.put("hasImage", ExternalPetService.hasPortrait());
        return result;
    }
    @PluginMethod public void getStatus(PluginCall call) { call.resolve(state()); }

    /** Opens Android's overlay settings. Query getStatus after returning to the app. */
    @PluginMethod public void requestPermission(PluginCall call) {
        if (!permitted()) {
            try {
                Intent settings = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName()));
                startActivityForResult(call, settings, "permissionReturned");
                return;
            } catch (Exception error) {
                call.reject("无法打开悬浮窗授权设置", error);
                return;
            }
        }
        call.resolve(state());
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void permissionReturned(PluginCall call, androidx.activity.result.ActivityResult result) {
        call.resolve(state());
    }

    @PluginMethod public void start(PluginCall call) {
        if (!permitted()) { call.reject("请先授予悬浮窗权限"); return; }
        try {
            ContextCompat.startForegroundService(getContext(), new Intent(getContext(), ExternalPetService.class));
            call.resolve(state());
        } catch (Exception error) {
            call.reject("外置桌宠启动失败", error);
        }
    }
    @PluginMethod public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), ExternalPetService.class));
        call.resolve(state());
    }

    /** Displays a character avatar/portrait in the native overlay (the JS side rasterizes SVG to PNG). */
    @PluginMethod public void setPetImage(PluginCall call) {
        String image = call.getString("image");
        if (image == null || image.length() > MAX_IMAGE_CHARS) {
            call.reject("图片数据为空或过大");
            return;
        }
        String payload;
        if (image.startsWith("data:image/png;base64,")) payload = image.substring("data:image/png;base64,".length());
        else if (image.startsWith("data:image/jpeg;base64,")) payload = image.substring("data:image/jpeg;base64,".length());
        else if (image.startsWith("data:image/jpg;base64,")) payload = image.substring("data:image/jpg;base64,".length());
        else if (image.startsWith("data:image/webp;base64,")) payload = image.substring("data:image/webp;base64,".length());
        else {
            call.reject("悬浮形象仅支持 PNG、JPEG 或 WebP 图片数据");
            return;
        }
        try {
            byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0 ||
                bounds.outWidth > 1024 || bounds.outHeight > 1024) {
                call.reject("图片尺寸无效或过大");
                return;
            }
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) {
                call.reject("图片数据无法读取");
                return;
            }
            ExternalPetService.setPortrait(bitmap);
            call.resolve(state());
        } catch (RuntimeException error) {
            call.reject("悬浮形象无法更新", error);
        }
    }

    /** Restores the built-in basic glyph; a failed image transfer uses the same fallback. */
    @PluginMethod public void clearPetImage(PluginCall call) {
        ExternalPetService.setPortrait(null);
        call.resolve(state());
    }

    @PluginMethod public void getNotificationStatus(PluginCall call) {
        call.resolve(PetNotificationListener.status(getContext()));
    }
    @PluginMethod public void requestNotificationPermission(PluginCall call) {
        if (PetNotificationListener.hasPermission(getContext())) {
            call.resolve(PetNotificationListener.status(getContext()));
            return;
        }
        try {
            startActivityForResult(call, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS), "notificationPermissionReturned");
        } catch (Exception error) {
            call.reject("无法打开通知读取授权设置", error);
        }
    }
    @com.getcapacitor.annotation.ActivityCallback
    private void notificationPermissionReturned(PluginCall call, androidx.activity.result.ActivityResult result) {
        call.resolve(PetNotificationListener.status(getContext()));
    }
    @PluginMethod public void setNotificationObservation(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) { call.reject("缺少 enabled 开关"); return; }
        if (!enabled) {
            PetNotificationListener.configure(false, new HashSet<>());
            call.resolve(PetNotificationListener.status(getContext()));
            return;
        }
        if (!PetNotificationListener.hasPermission(getContext())) { call.reject("请先授予通知读取权限"); return; }
        JSArray input = call.getArray("allowedPackages");
        if (input == null || input.length() == 0 || input.length() > 32) {
            call.reject("请选择 1 至 32 个允许的应用包名"); return;
        }
        Set<String> allowed = new HashSet<>();
        for (int i = 0; i < input.length(); i++) {
            String name = input.optString(i, "");
            if (!name.matches("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+")) {
                call.reject("应用包名格式无效"); return;
            }
            allowed.add(name);
        }
        PetNotificationListener.configure(true, allowed);
        call.resolve(PetNotificationListener.status(getContext()));
    }
    @PluginMethod public void getNotificationSnapshot(PluginCall call) {
        call.resolve(PetNotificationListener.snapshot(getContext()));
    }

    @PluginMethod public void getScreenCaptureStatus(PluginCall call) {
        call.resolve(PetScreenCaptureService.status(getContext()));
    }
    @PluginMethod public void requestScreenCapture(PluginCall call) {
        try {
            Intent consent = new Intent(getContext(), PetScreenCaptureActivity.class);
            consent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(consent);
            call.resolve(PetScreenCaptureService.status(getContext()));
        } catch (RuntimeException error) { call.reject("无法打开屏幕捕获授权", error); }
    }
    @PluginMethod public void requestUsagePermission(PluginCall call) {
        try {
            startActivityForResult(call, new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS), "usagePermissionReturned");
        } catch (RuntimeException error) { call.reject("无法打开使用情况访问设置", error); }
    }
    @com.getcapacitor.annotation.ActivityCallback
    private void usagePermissionReturned(PluginCall call, androidx.activity.result.ActivityResult result) {
        call.resolve(PetScreenCaptureService.status(getContext()));
    }
    @PluginMethod public void setScreenCaptureObservation(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) { call.reject("缺少 enabled 开关"); return; }
        if (!enabled) {
            PetScreenCaptureService.configure(false, new HashSet<>(), "low");
            getContext().stopService(new Intent(getContext(), PetScreenCaptureService.class));
            call.resolve(PetScreenCaptureService.status(getContext()));
            return;
        }
        if (!PetScreenCaptureService.usageGranted(getContext())) { call.reject("请先授予使用情况访问权限"); return; }
        JSArray input = call.getArray("allowedPackages");
        String frequency = call.getString("frequency", "low");
        if (input == null || input.length() == 0 || input.length() > 32 ||
            !(frequency.equals("low") || frequency.equals("medium") || frequency.equals("high"))) {
            call.reject("请选择 1 至 32 个包名和有效频率"); return;
        }
        Set<String> allowed = new HashSet<>();
        for (int i = 0; i < input.length(); i++) {
            String name = input.optString(i, "");
            if (!name.matches("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+")) {
                call.reject("应用包名格式无效"); return;
            }
            allowed.add(name);
        }
        PetScreenCaptureService.configure(true, allowed, frequency);
        call.resolve(PetScreenCaptureService.status(getContext()));
    }
    @PluginMethod public void getScreenCaptureImage(PluginCall call) {
        int max = Math.max(1, Math.min(3, call.getInt("max", 2)));
        call.resolve(PetScreenCaptureService.take(getContext(), max));
    }
    @PluginMethod public void stopScreenCapture(PluginCall call) {
        PetScreenCaptureService.configure(false, new HashSet<>(), "low");
        getContext().stopService(new Intent(getContext(), PetScreenCaptureService.class));
        call.resolve(PetScreenCaptureService.status(getContext()));
    }
}
