"use client";

import { Browser } from "@capacitor/browser";
import { Camera } from "@capacitor/camera";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { Share } from "@capacitor/share";
import { invoke } from "@tauri-apps/api/core";
import { isAndroidRuntime, isIOSRuntime, isWindowsRuntime } from "@/utils/platform";

export type HapticKind = "light" | "medium" | "success" | "warning" | "error";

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

const CUSTOM_UPI_SCHEMES = ["upi://", "tez://", "phonepe://", "paytmmp://", "intent://", "whatsapp://"];

export async function openExternalUrl(url: string): Promise<void> {
  if (typeof window === "undefined" || !url) return;

  if (isWindowsRuntime()) {
    try {
      await invoke("open_external_url", { url });
      return;
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
  }

  if (isAndroidRuntime() || isIOSRuntime()) {
    const lower = url.toLowerCase();
    const isCustomDeepLink = CUSTOM_UPI_SCHEMES.some((prefix) => lower.startsWith(prefix));
    if (isCustomDeepLink) {
      window.location.href = url;
      return;
    }
    try {
      await Browser.open({ url });
      return;
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
  }

  window.open(url, "_blank", "noopener,noreferrer");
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
    } catch {
      // User dismissed share sheet; fallback write to Documents
      await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: Directory.Documents,
        recursive: true,
      });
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
