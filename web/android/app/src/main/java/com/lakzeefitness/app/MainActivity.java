package com.lakzeefitness.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String PREFS_NAME = "lakzee_prefs";
    private static final String KEY_UI_THEME = "ui_theme";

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
