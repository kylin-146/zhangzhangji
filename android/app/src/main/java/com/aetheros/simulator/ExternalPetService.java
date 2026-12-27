package com.aetheros.simulator;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

/** A small native pet that remains visible above other applications after the web view is paused. */
public final class ExternalPetService extends Service {
    private static final String CHANNEL = "external_pet";
    private static final int NOTIFICATION_ID = 1109;
    /** Held in process memory until the page sends a new portrait or clears it. */
    private static volatile Bitmap portrait;
    private static volatile ExternalPetService instance;
    private WindowManager windows;
    private FrameLayout pet;
    private ImageView petImage;
    private TextView petGlyph;
    private WindowManager.LayoutParams placement;
    private Handler handler;
    private boolean collapsed;
    private static volatile boolean running;

    public static boolean isRunning() { return running; }
    public static boolean hasPortrait() { return portrait != null; }

    /** Called from the Capacitor bridge thread. The previous bitmap is left to the GC. */
    static void setPortrait(Bitmap image) {
        portrait = image;
        ExternalPetService current = instance;
        if (current != null && current.handler != null) current.handler.post(current::applyPortrait);
    }

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
        handler = new Handler(Looper.getMainLooper());
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "外置桌宠", NotificationManager.IMPORTANCE_LOW));
        }
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) launch = new Intent(this, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(this, 0, launch,
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        builder.setSmallIcon(R.mipmap.ic_launcher).setContentTitle("外置桌宠正在显示")
            .setContentText("点按返回蟑蟑机").setContentIntent(open).setOngoing(true);
        startForeground(NOTIFICATION_ID, builder.build());
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (Build.VERSION.SDK_INT >= 23 && !Settings.canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (pet == null) showPet();
        else applyPortrait();
        return START_NOT_STICKY;
    }

    private void showPet() {
        windows = (WindowManager) getSystemService(WINDOW_SERVICE);
        pet = new FrameLayout(this);
        GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[] {0xFFFFBB74, 0xFFDD7498});
        background.setCornerRadius(dp(40));
        background.setStroke(dp(2), 0xAAFFFFFF);
        pet.setBackground(background);
        pet.setClipToOutline(true);
        pet.setContentDescription("外置桌宠，点按打开蟑蟑机，长按收起或展开");

        petImage = new ImageView(this);
        petImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
        petImage.setContentDescription("当前出勤角色形象");
        pet.addView(petImage, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        petGlyph = new TextView(this);
        petGlyph.setTextSize(32);
        petGlyph.setTextColor(Color.WHITE);
        petGlyph.setGravity(Gravity.CENTER);
        pet.addView(petGlyph, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        applyPortrait();

        placement = new WindowManager.LayoutParams(dp(64), dp(64),
            Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT);
        placement.gravity = Gravity.TOP | Gravity.START;
        placement.x = getResources().getDisplayMetrics().widthPixels - dp(78);
        placement.y = dp(180);
        pet.setOnTouchListener(new View.OnTouchListener() {
            private int originX, originY;
            private float touchX, touchY;
            private long downAt;
            private boolean dragged;
            private long lastTap;
            private final Handler taps = new Handler(Looper.getMainLooper());
            private final Runnable openApp = () -> {
                Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
                if (open == null) open = new Intent(ExternalPetService.this, MainActivity.class);
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                startActivity(open);
            };
            @Override public boolean onTouch(View view, MotionEvent event) {
                switch (event.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        originX = placement.x; originY = placement.y;
                        touchX = event.getRawX(); touchY = event.getRawY();
                        downAt = android.os.SystemClock.uptimeMillis(); dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        int dx = Math.round(event.getRawX() - touchX);
                        int dy = Math.round(event.getRawY() - touchY);
                        if (Math.abs(dx) + Math.abs(dy) > dp(8)) dragged = true;
                        if (dragged) {
                            placement.x = Math.max(0, Math.min(getResources().getDisplayMetrics().widthPixels - placement.width, originX + dx));
                            placement.y = Math.max(0, Math.min(getResources().getDisplayMetrics().heightPixels - placement.height, originY + dy));
                            windows.updateViewLayout(pet, placement);
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!dragged && android.os.SystemClock.uptimeMillis() - downAt >= 550) {
                            collapsed = !collapsed;
                            placement.width = dp(collapsed ? 30 : 64);
                            placement.height = dp(collapsed ? 48 : 64);
                            if (collapsed) placement.x = getResources().getDisplayMetrics().widthPixels - placement.width;
                            else placement.x = Math.max(0, Math.min(placement.x,
                                getResources().getDisplayMetrics().widthPixels - placement.width));
                            applyPortrait();
                            windows.updateViewLayout(pet, placement);
                        } else if (!dragged) {
                            long now = android.os.SystemClock.uptimeMillis();
                            if (now - lastTap <= 350) {
                                lastTap = 0;
                                taps.removeCallbacks(openApp);
                                if (PetScreenCaptureService.status(ExternalPetService.this).optBoolean("projectionActive")) {
                                    PetScreenCaptureService.requestCapture();
                                } else {
                                    Intent consent = new Intent(ExternalPetService.this, PetScreenCaptureActivity.class);
                                    consent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                    startActivity(consent);
                                }
                                return true;
                            }
                            lastTap = now;
                            taps.postDelayed(openApp, 350);
                        }
                        return true;
                    default: return true;
                }
            }
        });
        try {
            windows.addView(pet, placement);
            running = true;
        } catch (RuntimeException error) {
            pet = null;
            petImage = null;
            petGlyph = null;
            stopSelf();
        }
    }

    /** Expanded + portrait shows the character; everything else keeps the basic glyph. */
    private void applyPortrait() {
        if (petImage == null || petGlyph == null) return;
        boolean showImage = !collapsed && portrait != null;
        if (showImage) {
            petImage.setImageBitmap(portrait);
            petImage.setVisibility(View.VISIBLE);
            petGlyph.setVisibility(View.GONE);
        } else {
            petImage.setImageDrawable(null);
            petImage.setVisibility(View.GONE);
            petGlyph.setVisibility(View.VISIBLE);
            petGlyph.setText(collapsed ? "›" : "✦");
        }
    }

    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }
    @Override public void onDestroy() {
        running = false;
        if (handler != null) handler.removeCallbacksAndMessages(null);
        if (pet != null && windows != null) {
            try { windows.removeView(pet); } catch (IllegalArgumentException ignored) { }
        }
        if (instance == this) instance = null;
        pet = null;
        petImage = null;
        petGlyph = null;
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent) { return null; }
}
