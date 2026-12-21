"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { isTauri } from "@tauri-apps/api/core";

export type RuntimePlatform = "web" | "android" | "ios" | "windows";

function detectTauriWindows(): boolean {
  if (typeof window === "undefined") return false;
  let runningInTauri = false;
  try {
    runningInTauri = Boolean(isTauri());
  } catch {
    runningInTauri = false;
  }
  if (!runningInTauri) {
    runningInTauri =
      "__TAURI_INTERNALS__" in window ||
      "__TAURI__" in window ||
      window.location?.hostname === "tauri.localhost";
  }
  if (!runningInTauri) return false;
  const ua = typeof navigator !== "undefined" ? `${navigator.platform} ${navigator.userAgent}` : "";
  return /win/i.test(ua);
}

function detectCapacitorPlatform(): "android" | "ios" | null {
  if (typeof window === "undefined") return null;
  try {
    if (!Capacitor.isNativePlatform()) return null;
    const platform = Capacitor.getPlatform();
    if (platform === "android") return "android";
    if (platform === "ios") return "ios";
    return null;
  } catch {
    return null;
  }
}

export function getPlatform(): RuntimePlatform {
  const cap = detectCapacitorPlatform();
  if (cap) return cap;
  if (detectTauriWindows()) return "windows";
  return "web";
}

export function isAndroidRuntime(): boolean {
  return detectCapacitorPlatform() === "android";
}

export function isIOSRuntime(): boolean {
  return detectCapacitorPlatform() === "ios";
}

export function isWindowsRuntime(): boolean {
  return detectTauriWindows();
}

export function isNativeRuntime(): boolean {
  return isAndroidRuntime() || isIOSRuntime() || isWindowsRuntime();
}

export function isWebRuntime(): boolean {
  return !isNativeRuntime();
}

export const isAndroid = isAndroidRuntime();
export const isIOS = isIOSRuntime();
export const isWindows = isWindowsRuntime();
export const isNative = isNativeRuntime();
export const isWeb = isWebRuntime();

export interface PlatformState {
  platform: RuntimePlatform;
  isWeb: boolean;
  isAndroid: boolean;
  isIOS: boolean;
  isWindows: boolean;
  isNative: boolean;
}

/**
 * Hydration-safe React hook returning active native/web platform flags.
 */
export function usePlatform(): PlatformState {
  const isBuildNative = process.env.NEXT_PUBLIC_NATIVE_APP === "1";
  const [state, setState] = useState<PlatformState>({
    platform: "web",
    isWeb: !isBuildNative,
    isAndroid: false,
    isIOS: false,
    isWindows: false,
    isNative: isBuildNative,
  });

  useEffect(() => {
    const platform = getPlatform();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({
      platform,
      isWeb: platform === "web",
      isAndroid: platform === "android",
      isIOS: platform === "ios",
      isWindows: platform === "windows",
      isNative: platform !== "web",
    });
  }, []);

  return state;
}

/**
 * Generates platform-compatible member edit route links:
 * Web SSR keeps /admin/members/:id/edit, while static native shells use /admin/members/edit?id=:id.
 */
export function getMemberEditHref(
  memberId: string,
  useStaticRoute = isNativeRuntime() || process.env.NEXT_PUBLIC_NATIVE_APP === "1"
): string {
  if (useStaticRoute) {
    return `/admin/members/edit/?id=${encodeURIComponent(memberId)}`;
  }
  return `/admin/members/${memberId}/edit`;
}

/**
 * Generates platform-compatible member plan assignment links:
 * Web SSR keeps /admin/members/:id/plan, while static native shells use /admin/members/plan/?id=:id.
 */
export function getMemberPlanHref(
  memberId: string,
  useStaticRoute = isNativeRuntime() || process.env.NEXT_PUBLIC_NATIVE_APP === "1"
): string {
  if (useStaticRoute) {
    return `/admin/members/plan/?id=${encodeURIComponent(memberId)}`;
  }
  return `/admin/members/${memberId}/plan`;
}
