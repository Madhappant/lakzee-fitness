package com.lakzeefitness.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class RestAlarmReceiver extends BroadcastReceiver {
    public static final int NOTIFICATION_ID = 4201;
    public static final String CHANNEL_ALERT = "lakzee_rest_over";
    public static final String CHANNEL_QUIET = "lakzee_rest_over_quiet";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_SOUND = "sound";
    public static final String EXTRA_VIBRATE = "vibrate";

    @Override
    public void onReceive(Context context, Intent intent) {
        String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
        String body = intent != null ? intent.getStringExtra(EXTRA_BODY) : null;
        boolean sound = intent == null || intent.getBooleanExtra(EXTRA_SOUND, true);
        boolean vibrate = intent == null || intent.getBooleanExtra(EXTRA_VIBRATE, true);

        if (title == null || title.trim().isEmpty()) {
            title = "Rest Complete";
        }
        if (body == null || body.trim().isEmpty()) {
            body = "Ready for your next set at Lakzee Fitness.";
        }

        if (sound) {
            playAlarmChime(context);
        }
        if (vibrate) {
            pulseVibration(context);
        }

        postNotification(context, title, body, vibrate);
    }

    private void playAlarmChime(Context context) {
        try {
            int savedPct = context.getSharedPreferences("lakzee_prefs", Context.MODE_PRIVATE)
                .getInt("alarm_volume_pct", 35);
            int clampedPct = Math.max(10, Math.min(80, Math.round(savedPct * 0.75f)));
            final ToneGenerator tone = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, clampedPct);
            tone.startTone(ToneGenerator.TONE_PROP_BEEP, 220);
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                try {
                    tone.release();
                } catch (Exception ignored) {
                    // Best-effort release
                }
            }, 450);
        } catch (Exception ignored) {
            // Non-fatal on restricted audio policies
        }
    }

    private void pulseVibration(Context context) {
        try {
            Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator == null || !vibrator.hasVibrator()) return;
            long[] pattern = new long[] { 0, 180, 90, 220 };
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1));
            } else {
                vibrator.vibrate(pattern, -1);
            }
        } catch (Exception ignored) {
            // Non-fatal on devices without vibrator
        }
    }

    private void postNotification(Context context, String title, String body, boolean vibrate) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            int granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS);
            if (granted != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        String channelId = vibrate ? CHANNEL_ALERT : CHANNEL_QUIET;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel existing = nm.getNotificationChannel(channelId);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                    channelId,
                    vibrate ? "Rest Timer Alerts" : "Rest Timer (Silent)",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Alerts when your workout rest timer finishes.");
                channel.enableVibration(vibrate);
                if (!vibrate) {
                    channel.setSound(null, null);
                }
                nm.createNotificationChannel(channel);
            }
        }

        Intent openApp = new Intent(context, MainActivity.class);
        openApp.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            context,
            NOTIFICATION_ID,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(contentIntent);

        nm.notify(NOTIFICATION_ID, builder.build());
    }
}
