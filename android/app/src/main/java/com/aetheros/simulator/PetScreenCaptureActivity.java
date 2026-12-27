package com.aetheros.simulator;

import android.app.Activity;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.os.Bundle;
import android.os.Build;
import androidx.core.content.ContextCompat;

/** A visible, same-APK system consent flow initiated by a pet double tap. */
public final class PetScreenCaptureActivity extends Activity {
    private static final int REQUEST_CAPTURE = 9031;
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) { finish(); return; }
        try {
            MediaProjectionManager manager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CAPTURE);
        } catch (RuntimeException error) { finish(); }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == REQUEST_CAPTURE && result == RESULT_OK && data != null) {
            Intent service = new Intent(this, PetScreenCaptureService.class);
            service.putExtra("resultCode", result);
            service.putExtra("resultData", data);
            try { ContextCompat.startForegroundService(this, service); }
            catch (RuntimeException ignored) { }
        }
        finish();
    }
}
