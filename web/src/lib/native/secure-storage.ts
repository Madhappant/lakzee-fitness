"use client";

import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { invoke } from "@tauri-apps/api/core";
import { isAndroidRuntime, isIOSRuntime, isWindowsRuntime } from "@/utils/platform";

const REFRESH_TOKEN_KEY = "lakzee_refresh_token_v1";

/**
 * Persists refresh tokens in OS-level secure storage for native shells
 * (Android Keystore, iOS Keychain, Windows Credential Manager).
 * Browser builds intentionally rely on HttpOnly cookies and never touch Web Storage.
 */
export async function getSecureRefreshToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;

  if (isWindowsRuntime()) {
    try {
      const value = await invoke<string | null>("get_secure_token", { key: REFRESH_TOKEN_KEY });
      return value && value.trim() ? value : null;
    } catch {
      return null;
    }
  }

  if (isAndroidRuntime() || isIOSRuntime()) {
    try {
      const value = await SecureStorage.get(REFRESH_TOKEN_KEY, false);
      return typeof value === "string" && value.trim() ? value : null;
    } catch {
      return null;
    }
  }

  return null;
}

export async function setSecureRefreshToken(token: string): Promise<void> {
  if (typeof window === "undefined" || !token.trim()) return;

  if (isWindowsRuntime()) {
    try {
      await invoke("set_secure_token", { key: REFRESH_TOKEN_KEY, value: token.trim() });
    } catch {
      // Non-fatal fallback
    }
    return;
  }

  if (isAndroidRuntime() || isIOSRuntime()) {
    try {
      await SecureStorage.set(REFRESH_TOKEN_KEY, token.trim(), false);
    } catch {
      // Non-fatal fallback
    }
  }
}

export async function clearSecureRefreshToken(): Promise<void> {
  if (typeof window === "undefined") return;

  if (isWindowsRuntime()) {
    try {
      await invoke("delete_secure_token", { key: REFRESH_TOKEN_KEY });
    } catch {
      // Key may not exist yet
    }
    return;
  }

  if (isAndroidRuntime() || isIOSRuntime()) {
    try {
      await SecureStorage.remove(REFRESH_TOKEN_KEY, false);
    } catch {
      // Key may not exist yet
    }
  }
}
