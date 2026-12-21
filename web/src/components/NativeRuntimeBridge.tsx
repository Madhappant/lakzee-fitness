"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { App } from "@capacitor/app";
import { Network } from "@capacitor/network";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { toast } from "sonner";
import { isAndroidRuntime, isIOSRuntime } from "@/utils/platform";

const ROOT_EXIT_ROUTES = new Set(["/", "/login", "/admin/dashboard", "/member/dashboard"]);

/**
 * Configures native mobile runtime hooks (StatusBar, SplashScreen, Android hardware
 * back button, deep links, and offline/online network transitions) without altering web behavior.
 */
export function NativeRuntimeBridge() {
  const router = useRouter();
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const pathnameRef = useRef(pathname);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    const isMobileNative = isAndroidRuntime() || isIOSRuntime();
    if (!isMobileNative || !resolvedTheme) return;
    const isLight = resolvedTheme === "light";
    if (typeof window !== "undefined") {
      try {
        (
          window as unknown as {
            LakzeeNativeBridge?: { setUiTheme?: (mode: string) => void };
          }
        ).LakzeeNativeBridge?.setUiTheme?.(isLight ? "light" : "dark");
      } catch {
        // Ignore native bridge theme errors outside Android wrapper
      }
    }
    void (async () => {
      try {
        await StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark });
        if (isAndroidRuntime()) {
          await StatusBar.setBackgroundColor({ color: isLight ? "#F5F5F7" : "#0A0A0C" });
        }
      } catch {
        // Ignore status bar style updates in unsupported WebViews
      }
    })();
  }, [resolvedTheme]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const isMobileNative = isAndroidRuntime() || isIOSRuntime();
    if (!isMobileNative) return;

    let cleanups: Array<() => Promise<void> | void> = [];
    let cancelled = false;

    const initMobileShell = async () => {
      try {
        if (isAndroidRuntime()) {
          await StatusBar.setOverlaysWebView({ overlay: true });
        }
      } catch {
        // Ignore status bar errors in restricted WebViews
      }

      try {
        await SplashScreen.hide({ fadeOutDuration: 220 });
      } catch {
        // Splash screen already hidden
      }

      try {
        const initialNet = await Network.getStatus();
        wasOfflineRef.current = !initialNet.connected;

        const netListener = await Network.addListener("networkStatusChange", (status) => {
          if (!status.connected) {
            wasOfflineRef.current = true;
            toast.warning("Offline mode: showing cached studio data", {
              id: "lakzee-network-status",
              duration: 4000,
            });
          } else if (wasOfflineRef.current) {
            wasOfflineRef.current = false;
            toast.success("Back online: syncing live data", {
              id: "lakzee-network-status",
              duration: 2500,
            });
            if (typeof window !== "undefined") {
              window.dispatchEvent(new Event("online"));
            }
          }
        });
        cleanups.push(() => netListener.remove());
      } catch {
        // Network listener optional
      }

      try {
        const backListener = await App.addListener("backButton", ({ canGoBack }) => {
          const current = pathnameRef.current?.replace(/\/$/, "") || "/";
          if (canGoBack && !ROOT_EXIT_ROUTES.has(current)) {
            window.history.back();
            return;
          }
          void App.minimizeApp();
        });
        cleanups.push(() => backListener.remove());
      } catch {
        // Back button only applies on Android
      }

      try {
        const urlListener = await App.addListener("appUrlOpen", ({ url }) => {
          try {
            const parsed = new URL(url);
            const isCustomScheme = parsed.protocol !== "http:" && parsed.protocol !== "https:";
            const rawPath =
              isCustomScheme && parsed.host
                ? `/${parsed.host}${parsed.pathname || ""}`
                : parsed.pathname || "/";
            const normalizedPath =
              rawPath.length > 1 && !rawPath.endsWith("/") ? `${rawPath}/` : rawPath;
            const targetPath = `${normalizedPath}${parsed.search || ""}`;
            if (targetPath && targetPath !== pathnameRef.current) {
              router.push(targetPath);
            }
          } catch {
            // Ignore malformed external URL
          }
        });
        cleanups.push(() => urlListener.remove());
      } catch {
        // Deep links optional
      }

      if (cancelled) {
        for (const fn of cleanups) {
          void fn();
        }
        cleanups = [];
      }
    };

    void initMobileShell();

    return () => {
      cancelled = true;
      for (const fn of cleanups) {
        void fn();
      }
    };
  }, [router]);

  return null;
}
