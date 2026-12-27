package com.aetheros.simulator;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.Process;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.HashSet;
import java.util.Random;
import java.util.Set;

/** One explicitly consented MediaProjection session. Frames stay in RAM until consumed. */
public final class PetScreenCaptureService extends Service {
    private static final String CHANNEL = "pet_screen_capture";
    private static final int NOTIFICATION_ID = 1110;
    private static final int MAX_PENDING_FRAMES = 3;
    private static final int MAX_CAPTURE_REQUESTS = 3;
    private static final long MAX_FRAME_AGE_MS = 2 * 60 * 1000L;
    private static final int MAX_FRAME_EDGE = 1280;
    private static final Object LOCK = new Object();
    private static final Random RANDOM = new Random();
    private static final ArrayDeque<Frame> pendingFrames = new ArrayDeque<>();
    private static volatile boolean autoEnabled;
    private static volatile String frequency = "low";
    private static volatile Set<String> allowed = Collections.emptySet();
    private static long nextFrameSeq = 1;
    private static int droppedFrames;
    private static int skippedSensitive;
    private static volatile PetScreenCaptureService instance;
    private HandlerThread thread;
    private Handler handler;
    private final ArrayDeque<Boolean> requests = new ArrayDeque<>();
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private String lastPackage = "";
    private long lastEventTime;
    private final Runnable watch = new Runnable() {
        @Override public void run() {
            if (projection == null) return;
            if (autoEnabled && usageGranted(PetScreenCaptureService.this)) {
                UsageStatsManager stats = (UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
                long now = System.currentTimeMillis();
                UsageEvents events = stats.queryEvents(Math.max(now - 10000, lastEventTime), now);
                UsageEvents.Event event = new UsageEvents.Event();
                while (events.hasNextEvent()) {
                    events.getNextEvent(event);
                    if ((event.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND ||
                        (Build.VERSION.SDK_INT >= 29 && event.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED)) &&
                        event.getTimeStamp() > lastEventTime) {
                        String name = event.getPackageName();
                        if (name != null && !name.equals(lastPackage)) {
                            lastPackage = name;
                            if (allowed.contains(name) && RANDOM.nextInt(100) < probability()) capture(true);
                        }
                    }
                    lastEventTime = Math.max(lastEventTime, event.getTimeStamp());
                }
                lastEventTime = Math.max(lastEventTime, now - 2000);
            }
            handler.postDelayed(this, 2000);
        }
    };

    private static final class Frame {
        final long seq;
        final String imageBase64;
        final String trigger;
        final long capturedAt;
        Frame(long seq, String imageBase64, String trigger, long capturedAt) {
            this.seq = seq; this.imageBase64 = imageBase64; this.trigger = trigger; this.capturedAt = capturedAt;
        }
    }

    private static int probability() { return "high".equals(frequency) ? 100 : "medium".equals(frequency) ? 50 : 20; }
    static boolean usageGranted(Context context) {
        AppOpsManager ops = (AppOpsManager) context.getSystemService(APP_OPS_SERVICE);
        return ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }
    static void configure(boolean enabled, Set<String> packages, String rate) {
        synchronized (LOCK) {
            autoEnabled = enabled;
            allowed = enabled ? Collections.unmodifiableSet(new HashSet<>(packages)) : Collections.emptySet();
            frequency = rate;
            droppedFrames += pendingFrames.size();
            pendingFrames.clear();
        }
        PetScreenCaptureService current = instance;
        if (current != null && current.handler != null) current.handler.post(() -> current.requests.clear());
    }
    static JSObject status(Context context) {
        JSObject value = new JSObject();
        synchronized (LOCK) {
            long now = System.currentTimeMillis();
            pruneExpiredLocked(now);
            value.put("enabled", autoEnabled);
            value.put("frequency", frequency);
            JSArray packages = new JSArray();
            for (String name : allowed) packages.put(name);
            value.put("allowedPackages", packages);
            value.put("imagePending", !pendingFrames.isEmpty());
            value.put("pendingFrameCount", pendingFrames.size());
            value.put("droppedFrames", droppedFrames);
            value.put("skippedSensitive", skippedSensitive);
        }
        value.put("usagePermissionGranted", usageGranted(context));
        value.put("projectionActive", instance != null && instance.projection != null);
        return value;
    }
    static JSObject take(Context context, int max) {
        JSObject value = status(context);
        KeyguardManager keyguard = (KeyguardManager) context.getSystemService(KEYGUARD_SERVICE);
        synchronized (LOCK) {
            long now = System.currentTimeMillis();
            // Never hand a locked-screen or stale frame to JavaScript.
            if (keyguard != null && (Build.VERSION.SDK_INT >= 23
                ? keyguard.isDeviceLocked() : keyguard.isKeyguardLocked())) {
                skippedSensitive += pendingFrames.size();
                pendingFrames.clear();
            }
            pruneExpiredLocked(now);
            JSArray frames = new JSArray();
            int limit = Math.max(1, Math.min(max, MAX_PENDING_FRAMES));
            Frame firstFrame = null;
            while (frames.length() < limit && !pendingFrames.isEmpty()) {
                Frame frame = pendingFrames.removeFirst();
                if (firstFrame == null) firstFrame = frame;
                JSObject item = new JSObject();
                item.put("imageBase64", frame.imageBase64);
                item.put("capturedAt", frame.capturedAt);
                item.put("trigger", frame.trigger);
                item.put("seq", frame.seq);
                frames.put(item);
            }
            value.put("frames", frames);
            if (firstFrame != null) {
                // Legacy single-frame fields for an older page bundle.
                value.put("imageBase64", firstFrame.imageBase64);
                value.put("capturedAt", firstFrame.capturedAt);
                value.put("trigger", firstFrame.trigger);
            }
            value.put("imagePending", !pendingFrames.isEmpty());
            value.put("pendingFrameCount", pendingFrames.size());
            value.put("droppedFrames", droppedFrames);
            value.put("skippedSensitive", skippedSensitive);
        }
        return value;
    }
    private static void pruneExpiredLocked(long now) {
        while (!pendingFrames.isEmpty()) {
            Frame frame = pendingFrames.peekFirst();
            if (frame == null || now - frame.capturedAt <= MAX_FRAME_AGE_MS) break;
            pendingFrames.removeFirst();
            droppedFrames++;
        }
    }
    static void requestCapture() {
        PetScreenCaptureService current = instance;
        if (current != null && current.handler != null) current.handler.post(() -> current.capture(false));
    }
    @Override public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("pet-screen-capture"); thread.start();
        handler = new Handler(thread.getLooper());
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "桌宠屏幕捕获", NotificationManager.IMPORTANCE_LOW));
        }
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !intent.hasExtra("resultData")) { stopSelf(); return START_NOT_STICKY; }
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        builder.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("桌宠屏幕捕获已授权")
            .setContentText("点按通知可返回应用关闭捕获").setOngoing(true);
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, builder.build(), android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            else startForeground(NOTIFICATION_ID, builder.build());
            Intent result = Build.VERSION.SDK_INT >= 33
                ? intent.getParcelableExtra("resultData", Intent.class) : intent.getParcelableExtra("resultData");
            MediaProjectionManager manager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            projection = manager.getMediaProjection(intent.getIntExtra("resultCode", 0), result);
            if (projection == null) throw new IllegalStateException("MediaProjection unavailable");
            projection.registerCallback(new MediaProjection.Callback() {
                @Override public void onStop() { stopSelf(); }
            }, handler);
            DisplayMetrics metrics = new DisplayMetrics();
            ((WindowManager) getSystemService(WINDOW_SERVICE)).getDefaultDisplay().getRealMetrics(metrics);
            reader = ImageReader.newInstance(metrics.widthPixels, metrics.heightPixels, PixelFormat.RGBA_8888, 2);
            reader.setOnImageAvailableListener(source -> readLatestFrame(), handler);
            display = projection.createVirtualDisplay("pet-consented-screen", metrics.widthPixels, metrics.heightPixels,
                metrics.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.getSurface(), null, handler);
            instance = this;
            lastEventTime = System.currentTimeMillis();
            handler.postDelayed(() -> capture(false), 400);
            handler.post(watch);
        } catch (RuntimeException error) { stopSelf(); }
        return START_NOT_STICKY;
    }
    private boolean locked() {
        KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (keyguard == null) return false;
        return Build.VERSION.SDK_INT >= 23 ? keyguard.isDeviceLocked() : keyguard.isKeyguardLocked();
    }
    private boolean interactive() {
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        return power == null || power.isInteractive();
    }
    private String foregroundPackage() {
        if (!usageGranted(this)) return null;
        UsageStatsManager stats = (UsageStatsManager) getSystemService(USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        UsageEvents events = stats.queryEvents(now - 10000, now);
        UsageEvents.Event event = new UsageEvents.Event();
        String name = null;
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            int type = event.getEventType();
            if (type == UsageEvents.Event.MOVE_TO_FOREGROUND ||
                (Build.VERSION.SDK_INT >= 29 && type == UsageEvents.Event.ACTIVITY_RESUMED)) {
                name = event.getPackageName();
            }
        }
        return name;
    }
    private void capture(boolean automatic) {
        if (projection == null || locked() || !interactive()) return;
        if (automatic) {
            String foreground = foregroundPackage();
            if (foreground == null || !allowed.contains(foreground)) return;
        }
        if (requests.size() >= MAX_CAPTURE_REQUESTS) requests.removeFirst();
        requests.addLast(automatic);
        readLatestFrame();
    }
    private void readLatestFrame() {
        ImageReader source = reader;
        // Keep the newest mirrored frame available while idle instead of draining
        // the reader, so a later manual double tap can take the current screen.
        if (source == null || requests.isEmpty()) return;
        Image image;
        try { image = source.acquireLatestImage(); }
        catch (RuntimeException error) { return; }
        if (image == null) return;
        try {
            if (requests.isEmpty()) return;
            if (locked() || !interactive()) {
                requests.clear();
                skippedSensitive++;
                return;
            }
            boolean automatic = requests.removeFirst();
            if (automatic) {
                String foreground = foregroundPackage();
                if (foreground == null || !allowed.contains(foreground)) {
                    skippedSensitive++;
                    return;
                }
            }
            Bitmap output = frameBitmap(image);
            if (output == null) return;
            try {
                if (blankOrSensitive(output)) {
                    skippedSensitive++;
                    return;
                }
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                if (!output.compress(Bitmap.CompressFormat.JPEG, 75, bytes)) return;
                String base64 = Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
                long now = System.currentTimeMillis();
                synchronized (LOCK) {
                    pruneExpiredLocked(now);
                    while (pendingFrames.size() >= MAX_PENDING_FRAMES) {
                        pendingFrames.removeFirst();
                        droppedFrames++;
                    }
                    pendingFrames.addLast(new Frame(nextFrameSeq++, base64,
                        automatic ? "auto" : "manual", now));
                }
            } finally { output.recycle(); }
        } catch (RuntimeException ignored) { }
        finally { image.close(); }
    }
    private Bitmap frameBitmap(Image image) {
        Image.Plane plane = image.getPlanes()[0];
        ByteBuffer bytes = plane.getBuffer();
        int pixelStride = plane.getPixelStride();
        if (pixelStride <= 0) return null;
        int stride = plane.getRowStride() / pixelStride;
        if (stride < image.getWidth()) return null;
        Bitmap padded = Bitmap.createBitmap(stride, image.getHeight(), Bitmap.Config.ARGB_8888);
        padded.copyPixelsFromBuffer(bytes);
        Bitmap cropped = Bitmap.createBitmap(padded, 0, 0, image.getWidth(), image.getHeight());
        padded.recycle();
        if (image.getWidth() <= MAX_FRAME_EDGE) return cropped;
        int height = Math.max(1, Math.round(cropped.getHeight() * (float) MAX_FRAME_EDGE / cropped.getWidth()));
        Bitmap scaled = Bitmap.createScaledBitmap(cropped, MAX_FRAME_EDGE, height, true);
        cropped.recycle();
        return scaled;
    }
    /** MediaProjection black-outs protected content; near-black or uniform frames are discarded. */
    private boolean blankOrSensitive(Bitmap bitmap) {
        int width = bitmap.getWidth(), height = bitmap.getHeight();
        if (width <= 0 || height <= 0) return true;
        int step = Math.max(1, Math.min(width, height) / 48);
        int first = bitmap.getPixel(0, 0);
        int fr = (first >> 16) & 0xff, fg = (first >> 8) & 0xff, fb = first & 0xff;
        int total = 0, dark = 0;
        boolean varied = false;
        for (int y = 0; y < height; y += step) {
            for (int x = 0; x < width; x += step) {
                int color = bitmap.getPixel(x, y);
                int r = (color >> 16) & 0xff, g = (color >> 8) & 0xff, b = color & 0xff;
                if (Math.max(r, Math.max(g, b)) <= 12) dark++;
                if (Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb) > 24) varied = true;
                total++;
            }
        }
        if (total == 0) return true;
        if ((double) dark / total >= 0.985) return true;
        return !varied;
    }
    @Override public void onDestroy() {
        instance = null;
        if (handler != null) handler.removeCallbacksAndMessages(null);
        if (display != null) display.release();
        if (reader != null) reader.close();
        if (projection != null) { MediaProjection active = projection; projection = null; active.stop(); }
        synchronized (LOCK) {
            droppedFrames += pendingFrames.size();
            pendingFrames.clear();
        }
        if (thread != null) thread.quitSafely();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
