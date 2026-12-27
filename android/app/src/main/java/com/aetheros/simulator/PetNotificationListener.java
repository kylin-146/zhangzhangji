package com.aetheros.simulator;

import android.app.KeyguardManager;
import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.text.TextUtils;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** Explicitly opted-in notification text, kept only in process memory. */
public final class PetNotificationListener extends NotificationListenerService {
    private static final int MAX_ENTRIES = 24;
    private static final int MAX_TEXT = 160;
    private static final long MAX_AGE_MS = 5 * 60 * 1000L;
    private static final ArrayDeque<Entry> recent = new ArrayDeque<>();
    private static Set<String> packages = Collections.emptySet();
    private static boolean enabled;
    private static boolean connected;
    private static long nextSeq = 1;

    private static final class Entry {
        final String packageName, title, text;
        final long timestamp;
        final long seq;
        Entry(String packageName, String title, String text, long timestamp, long seq) {
            this.packageName = packageName; this.title = title; this.text = text;
            this.timestamp = timestamp; this.seq = seq;
        }
    }

    static boolean hasPermission(Context context) {
        String listeners = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        if (TextUtils.isEmpty(listeners)) return false;
        ComponentName own = new ComponentName(context, PetNotificationListener.class);
        for (String name : listeners.split(":")) {
            ComponentName component = ComponentName.unflattenFromString(name);
            if (own.equals(component)) return true;
        }
        return false;
    }

    static synchronized void configure(boolean on, Set<String> allowed) {
        enabled = on && !allowed.isEmpty();
        packages = enabled ? Collections.unmodifiableSet(new HashSet<>(allowed)) : Collections.emptySet();
        recent.clear(); // Never retain text across an opt-in/whitelist change.
    }

    static synchronized JSObject status(Context context) {
        boolean granted = hasPermission(context);
        if (!granted && enabled) configure(false, Collections.emptySet());
        JSObject result = new JSObject();
        result.put("permissionGranted", granted);
        result.put("enabled", enabled);
        result.put("connected", connected);
        JSArray allowed = new JSArray();
        for (String name : packages) allowed.put(name);
        result.put("allowedPackages", allowed);
        return result;
    }

    static synchronized JSObject snapshot(Context context) {
        JSObject result = status(context);
        JSArray entries = new JSArray();
        long now = System.currentTimeMillis();
        while (!recent.isEmpty() && now - recent.peekFirst().timestamp > MAX_AGE_MS) recent.removeFirst();
        for (Entry entry : recent) {
            JSObject item = new JSObject();
            item.put("packageName", entry.packageName);
            item.put("title", entry.title);
            item.put("text", entry.text);
            item.put("timestamp", entry.timestamp);
            item.put("seq", entry.seq);
            entries.put(item);
        }
        result.put("entries", entries);
        return result;
    }

    @Override public void onListenerConnected() { synchronized (PetNotificationListener.class) { connected = true; } }
    @Override public void onListenerDisconnected() { synchronized (PetNotificationListener.class) { connected = false; recent.clear(); } }
    @Override public void onNotificationPosted(StatusBarNotification notification) {
        if (notification == null) return;
        synchronized (PetNotificationListener.class) {
            if (!enabled || !packages.contains(notification.getPackageName()) || !hasPermission(this)) return;
            // Do not read notification text while the device is locked; the lock-screen
            // preview is more revealing than the notification the user opted into.
            KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            if (keyguard != null && (Build.VERSION.SDK_INT >= 23
                ? keyguard.isDeviceLocked() : keyguard.isKeyguardLocked())) return;
            Notification data = notification.getNotification();
            if (data == null || data.extras == null) return;
            CharSequence heading = data.extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence body = data.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if (body == null) body = data.extras.getCharSequence(Notification.EXTRA_TEXT);
            String title = clean(heading), text = clean(body);
            if (title.isEmpty() && text.isEmpty()) return;
            recent.addLast(new Entry(notification.getPackageName(), title, text,
                System.currentTimeMillis(), nextSeq++));
            while (recent.size() > MAX_ENTRIES) recent.removeFirst();
        }
    }
    private static String clean(CharSequence value) {
        if (value == null) return "";
        String text = value.toString().replaceAll("[\\p{Cntrl}&&[^\\n]]", " ").trim();
        return text.length() <= MAX_TEXT ? text : text.substring(0, MAX_TEXT);
    }
    @Override public void onDestroy() {
        synchronized (PetNotificationListener.class) { connected = false; recent.clear(); }
        super.onDestroy();
    }
}
