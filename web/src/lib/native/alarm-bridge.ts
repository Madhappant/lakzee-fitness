"use client";

import { invoke } from "@tauri-apps/api/core";
import { isAndroidRuntime, isIOSRuntime, isWindowsRuntime } from "@/utils/platform";

export type AlarmPermissionState = "granted" | "default" | "denied" | "unsupported";

export interface NativeAlarmStatus {
  platform: "android" | "ios" | "windows" | "web";
  backend: "alarm-manager" | "un-notification" | "winrt-toast" | "web-audio";
  notifications: AlarmPermissionState;
  exactAlarm: AlarmPermissionState;
  canSchedule: boolean;
}

export interface NativeAlarmScheduleInput {
  triggerAtMs: number;
  title: string;
  body: string;
  soundId: string;
  sound: boolean;
  vibrate: boolean;
  volumePct?: number;
}

interface AndroidAlarmBridge {
  getAlarmStatus?: () => string;
  requestAlarmPermissions?: () => void;
  openExactAlarmSettings?: () => void;
  setAlarmVolume?: (volumePct: number) => void;
  scheduleRestAlarm?: (
    triggerAtMs: number,
    title: string,
    body: string,
    soundId: string,
    sound: boolean,
    vibrate: boolean
  ) => boolean;
  cancelRestAlarm?: () => void;
}

interface WebkitAlarmHandler {
  postMessage: (payload: Record<string, unknown>) => void;
}

type WindowWithAlarmBridges = Window & {
  LakzeeNativeBridge?: AndroidAlarmBridge;
  webkit?: {
    messageHandlers?: {
      lakzeeAlarm?: WebkitAlarmHandler;
    };
  };
  __lakzeeAlarmCallback?: (id: string, payload: Record<string, unknown>) => void;
};

let callbackSeq = 1;
const pendingIOSCallbacks = new Map<string, (payload: Record<string, unknown>) => void>();

function ensureIOSCallbackDispatcher(): void {
  if (typeof window === "undefined") return;
  const win = window as WindowWithAlarmBridges;
  if (win.__lakzeeAlarmCallback) return;
  win.__lakzeeAlarmCallback = (id: string, payload: Record<string, unknown>) => {
    const resolver = pendingIOSCallbacks.get(id);
    if (!resolver) return;
    pendingIOSCallbacks.delete(id);
    resolver(payload);
  };
}

function postIOSAlarmMessage(payload: Record<string, unknown>, timeoutMs = 4000): Promise<Record<string, unknown> | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const win = window as WindowWithAlarmBridges;
  const handler = win.webkit?.messageHandlers?.lakzeeAlarm;
  if (!handler) return Promise.resolve(null);

  ensureIOSCallbackDispatcher();
  const callbackId = `cb_${Date.now()}_${callbackSeq++}`;
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingIOSCallbacks.delete(callbackId);
      resolve(null);
    }, timeoutMs);
    pendingIOSCallbacks.set(callbackId, (data) => {
      window.clearTimeout(timer);
      resolve(data);
    });
    try {
      handler.postMessage({ ...payload, callbackId });
    } catch {
      window.clearTimeout(timer);
      pendingIOSCallbacks.delete(callbackId);
      resolve(null);
    }
  });
}

function normalizePerm(raw: unknown): AlarmPermissionState {
  if (raw === "granted" || raw === "default" || raw === "denied" || raw === "unsupported") {
    return raw;
  }
  return "unsupported";
}

export async function getNativeAlarmStatus(): Promise<NativeAlarmStatus | null> {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithAlarmBridges;

  // Android Capacitor APK (AlarmManager bridge)
  if (win.LakzeeNativeBridge?.getAlarmStatus) {
    try {
      const parsed = JSON.parse(win.LakzeeNativeBridge.getAlarmStatus()) as Record<string, unknown>;
      return {
        platform: "android",
        backend: "alarm-manager",
        notifications: normalizePerm(parsed.notifications),
        exactAlarm: normalizePerm(parsed.exactAlarm),
        canSchedule: Boolean(parsed.canSchedule),
      };
    } catch {
      return null;
    }
  }

  // Windows Tauri v2 EXE (WinRT Toast bridge)
  if (isWindowsRuntime()) {
    try {
      const res = await invoke<Record<string, unknown>>("get_windows_alarm_status");
      return {
        platform: "windows",
        backend: "winrt-toast",
        notifications: normalizePerm(res?.notifications ?? "granted"),
        exactAlarm: normalizePerm(res?.exactAlarm ?? "granted"),
        canSchedule: Boolean(res?.canSchedule ?? true),
      };
    } catch {
      return null;
    }
  }

  // iOS Capacitor IPA (UNUserNotificationCenter bridge)
  if (isIOSRuntime() || win.webkit?.messageHandlers?.lakzeeAlarm) {
    const res = await postIOSAlarmMessage({ action: "status" });
    if (!res) return null;
    return {
      platform: "ios",
      backend: "un-notification",
      notifications: normalizePerm(res.notifications),
      exactAlarm: normalizePerm(res.exactAlarm),
      canSchedule: Boolean(res.canSchedule),
    };
  }

  // Also detect mock/injected Android runtime when checking platform
  if (isAndroidRuntime()) {
    return null;
  }

  return null;
}

export async function requestNativeAlarmPermissions(): Promise<AlarmPermissionState | null> {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithAlarmBridges;

  if (win.LakzeeNativeBridge?.requestAlarmPermissions) {
    try {
      win.LakzeeNativeBridge.requestAlarmPermissions();
      return "default";
    } catch {
      return null;
    }
  }

  if (isIOSRuntime() || win.webkit?.messageHandlers?.lakzeeAlarm) {
    const res = await postIOSAlarmMessage({ action: "requestPermission" }, 15_000);
    return res ? normalizePerm(res.notifications) : null;
  }

  if (isWindowsRuntime()) {
    await openNativeAlarmSettings();
    return "granted";
  }

  return null;
}

export async function openNativeAlarmSettings(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const win = window as WindowWithAlarmBridges;

  if (win.LakzeeNativeBridge?.openExactAlarmSettings) {
    try {
      win.LakzeeNativeBridge.openExactAlarmSettings();
      return true;
    } catch {
      return false;
    }
  }

  if (isIOSRuntime() || win.webkit?.messageHandlers?.lakzeeAlarm) {
    const res = await postIOSAlarmMessage({ action: "openSettings" });
    return Boolean(res?.opened);
  }

  if (isWindowsRuntime()) {
    try {
      await invoke("open_windows_notification_settings");
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function setNativeAlarmVolume(volumePct: number): void {
  if (typeof window === "undefined") return;
  const win = window as WindowWithAlarmBridges;
  const pct = Math.max(10, Math.min(100, Math.round(volumePct)));
  if (win.LakzeeNativeBridge?.setAlarmVolume) {
    try {
      win.LakzeeNativeBridge.setAlarmVolume(pct);
    } catch {
      // Non-fatal on older APK shells
    }
  }
}

export function scheduleNativeRestAlarm(input: NativeAlarmScheduleInput): boolean {
  if (typeof window === "undefined") return false;
  const win = window as WindowWithAlarmBridges;

  if (typeof input.volumePct === "number") {
    setNativeAlarmVolume(input.volumePct);
  }

  if (win.LakzeeNativeBridge?.scheduleRestAlarm) {
    try {
      return Boolean(
        win.LakzeeNativeBridge.scheduleRestAlarm(
          Math.round(input.triggerAtMs),
          input.title,
          input.body,
          input.soundId,
          input.sound,
          input.vibrate
        )
      );
    } catch {
      return false;
    }
  }

  if (isIOSRuntime() || win.webkit?.messageHandlers?.lakzeeAlarm) {
    void postIOSAlarmMessage({
      action: "schedule",
      triggerAtMs: Math.round(input.triggerAtMs),
      title: input.title,
      body: input.body,
      soundId: input.soundId,
      sound: input.sound,
      vibrate: input.vibrate,
    });
    return true;
  }

  return false;
}

export function cancelNativeRestAlarm(): void {
  if (typeof window === "undefined") return;
  const win = window as WindowWithAlarmBridges;

  if (win.LakzeeNativeBridge?.cancelRestAlarm) {
    try {
      win.LakzeeNativeBridge.cancelRestAlarm();
    } catch {
      // Non-fatal
    }
    return;
  }

  if (isIOSRuntime() || win.webkit?.messageHandlers?.lakzeeAlarm) {
    void postIOSAlarmMessage({ action: "cancel" });
  }
}

export async function showWindowsRestToast(title: string, body: string, sound: boolean): Promise<boolean> {
  if (typeof window === "undefined" || !isWindowsRuntime()) return false;
  try {
    await invoke("show_windows_alarm_notification", { title, body, sound });
    return true;
  } catch {
    return false;
  }
}
