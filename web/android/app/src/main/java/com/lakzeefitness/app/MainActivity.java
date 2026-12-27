package com.lakzeefitness.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final String PREFS_NAME = "lakzee_prefs";
    private static final String KEY_UI_THEME = "ui_theme";
    private static final int REQ_POST_NOTIFICATIONS = 4202;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String savedTheme = prefs.getString(KEY_UI_THEME, "dark");
        boolean isLight = "light".equalsIgnoreCase(savedTheme);
        AppCompatDelegate.setDefaultNightMode(
            isLight
                ? AppCompatDelegate.MODE_NIGHT_NO
                : AppCompatDelegate.MODE_NIGHT_YES
        );
        super.onCreate(savedInstanceState);
        getTheme().applyStyle(
            isLight ? R.style.LakzeeThemeOverlayLight : R.style.LakzeeThemeOverlayDark,
            true
        );
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(
                new LakzeeExternalLauncher(),
                "LakzeeNativeBridge"
            );
        }
    }

    private final class LakzeeExternalLauncher {
        @JavascriptInterface
        public boolean openExternal(String rawUrl) {
            if (rawUrl == null || rawUrl.trim().isEmpty()) {
                return false;
            }
            return launchUriWithFallbacks(rawUrl.trim());
        }

        @JavascriptInterface
        public void setUiTheme(String mode) {
            String normalized = "light".equalsIgnoreCase(mode) ? "light" : "dark";
            boolean isLight = "light".equals(normalized);
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_UI_THEME, normalized)
                .apply();
            int targetNightMode = isLight
                ? AppCompatDelegate.MODE_NIGHT_NO
                : AppCompatDelegate.MODE_NIGHT_YES;
            runOnUiThread(() -> {
                if (AppCompatDelegate.getDefaultNightMode() != targetNightMode) {
                    AppCompatDelegate.setDefaultNightMode(targetNightMode);
                }
                getTheme().applyStyle(
                    isLight ? R.style.LakzeeThemeOverlayLight : R.style.LakzeeThemeOverlayDark,
                    true
                );
                WindowInsetsControllerCompat insetsController =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                if (insetsController != null) {
                    insetsController.setAppearanceLightStatusBars(isLight);
                    insetsController.setAppearanceLightNavigationBars(isLight);
                }
            });
        }

        @JavascriptInterface
        public String getAlarmStatus() {
            try {
                JSONObject json = new JSONObject();
                json.put("platform", "android");
                json.put("backend", "alarm-manager");

                String notifState = "granted";
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    int granted = ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.POST_NOTIFICATIONS
                    );
                    if (granted != PackageManager.PERMISSION_GRANTED) {
                        notifState = "default";
                    }
                }
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && !nm.areNotificationsEnabled()) {
                    notifState = "denied";
                }
                json.put("notifications", notifState);

                String exactState = "granted";
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                    exactState = (am != null && am.canScheduleExactAlarms()) ? "granted" : "denied";
                }
                json.put("exactAlarm", exactState);
                json.put("canSchedule", true);
                return json.toString();
            } catch (Exception ignored) {
                return "{\"platform\":\"android\",\"notifications\":\"unsupported\",\"exactAlarm\":\"unsupported\",\"canSchedule\":false}";
            }
        }

        @JavascriptInterface
        public void requestAlarmPermissions() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    int granted = ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.POST_NOTIFICATIONS
                    );
                    if (granted != PackageManager.PERMISSION_GRANTED) {
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[] { Manifest.permission.POST_NOTIFICATIONS },
                            REQ_POST_NOTIFICATIONS
                        );
                        return;
                    }
                }
                openAppNotificationSettings();
            });
        }

        @JavascriptInterface
        public void openExactAlarmSettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                        intent.setData(Uri.parse("package:" + getPackageName()));
                        startActivity(intent);
                        return;
                    }
                } catch (Exception ignored) {
                    // Fallback to app details settings below
                }
                openAppNotificationSettings();
            });
        }

        @JavascriptInterface
        public void setAlarmVolume(int volumePct) {
            int clamped = Math.max(10, Math.min(100, volumePct));
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putInt("alarm_volume_pct", clamped)
                .apply();
        }

        @JavascriptInterface
        public boolean scheduleRestAlarm(
            long triggerAtMs,
            String title,
            String body,
            String soundId,
            boolean sound,
            boolean vibrate
        ) {
            try {
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am == null || triggerAtMs <= System.currentTimeMillis()) {
                    return false;
                }
                cancelRestAlarm();

                Intent intent = new Intent(MainActivity.this, RestAlarmReceiver.class);
                intent.putExtra(RestAlarmReceiver.EXTRA_TITLE, title);
                intent.putExtra(RestAlarmReceiver.EXTRA_BODY, body);
                intent.putExtra(RestAlarmReceiver.EXTRA_SOUND, sound);
                intent.putExtra(RestAlarmReceiver.EXTRA_VIBRATE, vibrate);
                intent.putExtra("soundId", soundId);

                PendingIntent pi = PendingIntent.getBroadcast(
                    MainActivity.this,
                    RestAlarmReceiver.NOTIFICATION_ID,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (am.canScheduleExactAlarms()) {
                        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                    } else {
                        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                } else {
                    am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
                }
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public void cancelRestAlarm() {
            try {
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                Intent intent = new Intent(MainActivity.this, RestAlarmReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                    MainActivity.this,
                    RestAlarmReceiver.NOTIFICATION_ID,
                    intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                );
                if (am != null && pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.cancel(RestAlarmReceiver.NOTIFICATION_ID);
                }
            } catch (Exception ignored) {
                // Best-effort cleanup
            }
        }
    }

    private void openAppNotificationSettings() {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                    .setData(Uri.parse("package:" + getPackageName()));
            }
            startActivity(intent);
        } catch (Exception ignored) {
            // Non-fatal
        }
    }

    private boolean isAllowedExternalScheme(String scheme) {
        return "https".equals(scheme)
            || "http".equals(scheme)
            || "whatsapp".equals(scheme)
            || "mailto".equals(scheme)
            || "tel".equals(scheme)
            || "upi".equals(scheme)
            || "tez".equals(scheme)
            || "phonepe".equals(scheme)
            || "paytmmp".equals(scheme)
            || "intent".equals(scheme);
    }

    private Uri toWhatsAppDeepLink(Uri sourceUri, String host) {
        String digits = "";
        if ("wa.me".equals(host) && sourceUri.getPath() != null) {
            digits = sourceUri.getPath().replaceAll("\\D", "");
        }
        if (digits.isEmpty()) {
            String phoneParam = sourceUri.getQueryParameter("phone");
            if (phoneParam != null) {
                digits = phoneParam.replaceAll("\\D", "");
            }
        }
        if (digits.length() == 10) {
            digits = "91" + digits;
        }

        Uri.Builder builder = new Uri.Builder().scheme("whatsapp").authority("send");
        if (!digits.isEmpty()) {
            builder.appendQueryParameter("phone", digits);
        }
        String text = sourceUri.getQueryParameter("text");
        if (text != null && !text.isEmpty()) {
            builder.appendQueryParameter("text", text);
        }
        return builder.build();
    }

    private boolean startIfResolvable(Intent intent) {
        PackageManager pm = getPackageManager();
        if (intent.resolveActivity(pm) == null) {
            return false;
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        runOnUiThread(() -> {
            try {
                startActivity(intent);
            } catch (Exception ignored) {
                // Best-effort dispatch after resolveActivity verified target
            }
        });
        return true;
    }

    private boolean launchUriWithFallbacks(String rawUrl) {
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

            if (!isAllowedExternalScheme(scheme)) {
                return false;
            }

            if (("http".equals(scheme) || "https".equals(scheme))
                && ("wa.me".equals(host) || "api.whatsapp.com".equals(host))) {
                Uri waUri = toWhatsAppDeepLink(uri, host);
                if (startIfResolvable(new Intent(Intent.ACTION_VIEW, waUri))) {
                    return true;
                }
            }

            if ("mailto".equals(scheme)) {
                if (startIfResolvable(new Intent(Intent.ACTION_SENDTO, uri))) {
                    return true;
                }
            }

            if ("intent".equals(scheme)) {
                Intent parsedIntent = Intent.parseUri(rawUrl, Intent.URI_INTENT_SCHEME);
                parsedIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                parsedIntent.setComponent(null);
                parsedIntent.setSelector(null);
                if (startIfResolvable(parsedIntent)) {
                    return true;
                }
                String fallbackUrl = parsedIntent.getStringExtra("browser_fallback_url");
                if (fallbackUrl != null && !fallbackUrl.trim().isEmpty()) {
                    Uri fallbackUri = Uri.parse(fallbackUrl.trim());
                    String fbScheme = fallbackUri.getScheme() != null ? fallbackUri.getScheme().toLowerCase() : "";
                    if ("https".equals(fbScheme) || "http".equals(fbScheme)) {
                        return startIfResolvable(new Intent(Intent.ACTION_VIEW, fallbackUri));
                    }
                }
                return false;
            }

            return startIfResolvable(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            return false;
        }
    }
}
