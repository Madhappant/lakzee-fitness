"use client";

import { Browser } from "@capacitor/browser";
import { Camera } from "@capacitor/camera";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { invoke } from "@tauri-apps/api/core";
import { isAndroidRuntime, isIOSRuntime, isWindowsRuntime } from "@/utils/platform";

export type HapticKind = "light" | "medium" | "success" | "warning" | "error";

declare global {
  interface Window {
    LakzeeNativeBridge?: {
      openExternal?: (url: string) => boolean;
    };
  }
}

export async function triggerHaptic(kind: HapticKind = "light"): Promise<void> {
  if (!isAndroidRuntime() && !isIOSRuntime()) return;
  try {
    if (kind === "light") {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (kind === "medium") {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else if (kind === "success") {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (kind === "warning") {
      await Haptics.notification({ type: NotificationType.Warning });
    } else {
      await Haptics.notification({ type: NotificationType.Error });
    }
  } catch {
    // Non-fatal on simulators or devices without haptic engine
  }
}

const NATIVE_INTENT_SCHEMES = [
  "upi://",
  "tez://",
  "phonepe://",
  "paytmmp://",
  "intent://",
  "whatsapp://",
  "mailto:",
  "tel:",
];

/**
 * Converts a https://wa.me/... or https://api.whatsapp.com/... link into a direct
 * whatsapp://send?... deep link so native mobile shells launch WhatsApp directly
 * without trapping users in an embedded Chrome Custom Tab.
 */
export function toWhatsAppDeepLinkUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host !== "wa.me" && host !== "api.whatsapp.com") {
      return null;
    }

    let digits = parsed.pathname.replace(/\D/g, "");
    if (!digits) {
      digits = (parsed.searchParams.get("phone") || "").replace(/\D/g, "");
    }
    if (digits.length === 10) {
      digits = `91${digits}`;
    }

    const parts: string[] = [];
    if (digits) parts.push(`phone=${encodeURIComponent(digits)}`);
    const text = parsed.searchParams.get("text");
    if (text) parts.push(`text=${encodeURIComponent(text)}`);

    return parts.length > 0 ? `whatsapp://send?${parts.join("&")}` : "whatsapp://send";
  } catch {
    return null;
  }
}

export async function openExternalUrl(url: string): Promise<boolean> {
  if (typeof window === "undefined" || !url) return false;
  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();
  const isCustomIntent = NATIVE_INTENT_SCHEMES.some((prefix) => lower.startsWith(prefix));

  if (isWindowsRuntime()) {
    try {
      await invoke("open_external_url", { url: trimmed });
      return true;
    } catch {
      if (lower.startsWith("mailto:") || lower.startsWith("tel:") || lower.startsWith("whatsapp://")) {
        window.location.href = trimmed;
        return true;
      }
      window.open(trimmed, "_blank", "noopener,noreferrer");
      return true;
    }
  }

  if (isAndroidRuntime()) {
    try {
      if (window.LakzeeNativeBridge?.openExternal?.(trimmed)) {
        return true;
      }
    } catch {
      // Fall through to WebView intent / Capacitor Browser fallback
    }

    if (isCustomIntent) {
      window.location.href = trimmed;
      return true;
    }

    const waDeepLink = toWhatsAppDeepLinkUrl(trimmed);
    if (waDeepLink) {
      window.location.href = waDeepLink;
      return true;
    }

    try {
      await Browser.open({ url: trimmed });
      return true;
    } catch {
      window.open(trimmed, "_blank", "noopener,noreferrer");
      return true;
    }
  }

  if (isIOSRuntime()) {
    if (isCustomIntent) {
      window.location.href = trimmed;
      return true;
    }

    const waDeepLink = toWhatsAppDeepLinkUrl(trimmed);
    if (waDeepLink) {
      window.location.href = waDeepLink;
      return true;
    }

    try {
      await Browser.open({ url: trimmed });
      return true;
    } catch {
      window.open(trimmed, "_blank", "noopener,noreferrer");
      return true;
    }
  }

  const popup = window.open(trimmed, "_blank", "noopener,noreferrer");
  if (!popup && (lower.startsWith("mailto:") || lower.startsWith("tel:"))) {
    window.location.href = trimmed;
  }
  return true;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error || new Error("Failed to read file data"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Downloads PDF receipts, Diet Charts, or CSV exports across Web, Windows Downloads folder,
 * and mobile Filesystem + Share sheet cleanly.
 */
export async function saveOrShareBlob(blob: Blob, filename: string): Promise<{ savedPath?: string }> {
  if (isWindowsRuntime()) {
    const base64Data = await blobToBase64(blob);
    const savedPath = await invoke<string>("save_file_to_downloads", {
      filename,
      base64Data,
    });
    return { savedPath };
  }

  if (isAndroidRuntime() || isIOSRuntime()) {
    const base64Data = await blobToBase64(blob);
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const written = await Filesystem.writeFile({
      path: safeName,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    try {
      await Share.share({
        title: safeName,
        url: written.uri,
        dialogTitle: `Save or share ${safeName}`,
      });
    } catch (shareErr) {
      const msg = shareErr instanceof Error ? shareErr.message : String(shareErr ?? "");
      const isCancelled = /cancel|dismiss|abort/i.test(msg);
      if (!isCancelled) {
        const docsWritten = await Filesystem.writeFile({
          path: safeName,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });
        return { savedPath: docsWritten.uri };
      }
    }
    return { savedPath: written.uri };
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return {};
}

/**
 * Ensures runtime OS camera permission is granted before launching WebView QR scanner on Android/iOS.
 */
export async function ensureCameraPermission(): Promise<boolean> {
  if (!isAndroidRuntime() && !isIOSRuntime()) {
    return true;
  }
  try {
    const status = await Camera.checkPermissions();
    if (status.camera === "granted" || status.camera === "limited") {
      return true;
    }
    const requested = await Camera.requestPermissions({ permissions: ["camera"] });
    return requested.camera === "granted" || requested.camera === "limited";
  } catch {
    return true;
  }
}
