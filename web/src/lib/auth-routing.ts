import { isNativeRuntime } from "@/utils/platform";

export const IS_NATIVE_EXPORT_BUILD = process.env.NEXT_PUBLIC_NATIVE_APP === "1";

/**
 * Returns true when running inside a native-only desktop/mobile app build or
 * runtime shell (Windows Tauri, Android Capacitor, or iOS Capacitor).
 */
export function isNativeAppShell(): boolean {
  return IS_NATIVE_EXPORT_BUILD || isNativeRuntime();
}

/**
 * Resolves the post-login landing portal route based on the user's backend role.
 * Members go to the Member Portal; Trainers go to Assigned Members; Admin/Staff
 * roles go to the Admin Studio Dashboard.
 */
export function getPostLoginRoute(role?: string | null): string {
  if (!role) return "/login";
  const normalized = role.trim().toUpperCase();
  if (normalized === "MEMBER") {
    return "/member/dashboard";
  }
  if (normalized === "TRAINER") {
    return "/admin/members";
  }
  return "/admin/dashboard";
}

/**
 * Reads an existing authenticated session role from localStorage when present.
 * Returns null if unauthenticated, malformed, or executed on the server.
 */
export function readStoredAuthRole(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const token = window.localStorage.getItem("lakzee_token");
    const rawUser = window.localStorage.getItem("lakzee_user");
    if (!token || !rawUser) return null;
    const parsed = JSON.parse(rawUser) as { role?: unknown } | null;
    if (parsed && typeof parsed.role === "string" && parsed.role.trim()) {
      return parsed.role.trim().toUpperCase();
    }
  } catch {
    // Ignore corrupted storage entries
  }
  return null;
}

/**
 * Validates optional ?redirect= targets so members cannot be routed to /admin/*
 * or external origins after logging in.
 */
export function resolvePostLoginDestination(
  role?: string | null,
  requestedRedirect?: string | null
): string {
  const roleDefault = getPostLoginRoute(role);
  if (!requestedRedirect || typeof window === "undefined") {
    return roleDefault;
  }

  const trimmed = requestedRedirect.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return roleDefault;
  }

  const normalizedRole = (role || "").trim().toUpperCase();
  if (trimmed.startsWith("/admin") && normalizedRole === "MEMBER") {
    return "/member/dashboard";
  }
  if (trimmed.startsWith("/member") && normalizedRole !== "MEMBER") {
    return roleDefault;
  }

  return trimmed;
}
