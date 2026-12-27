"use client";

import { triggerHaptic } from "@/lib/native/bridge";
import { showWindowsRestToast } from "@/lib/native/alarm-bridge";
import { isAndroidRuntime, isIOSRuntime, isWindowsRuntime } from "@/utils/platform";

export type TimerSoundId = "chime" | "classic" | "bell" | "beep" | "whistle" | "soft";

export interface TimerAlarmPrefs {
  soundEnabled: boolean;
  soundId: TimerSoundId;
  volume: number; // 0.1 to 1.0 master multiplier
  countdownTicks: boolean;
  vibrate: boolean;
  flashScreen: boolean;
  playOnSilent: boolean;
}

export interface TimerToneSpec {
  freq: number;
  dur: number;
  offset: number;
  glideTo?: number;
}

export interface TimerSoundPreset {
  id: TimerSoundId;
  label: string;
  description: string;
  peak: number;
  holdRatio: number;
  timbre: "sine" | "bright" | "bell";
  tones: TimerToneSpec[];
}

export const TIMER_PREFS_STORAGE_KEY = "lakzee_timer_prefs_v1";

export const DEFAULT_TIMER_PREFS: TimerAlarmPrefs = {
  soundEnabled: true,
  soundId: "soft",
  volume: 0.35,
  countdownTicks: true,
  vibrate: true,
  flashScreen: true,
  playOnSilent: false,
};

function clampVolume(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_TIMER_PREFS.volume;
  return Math.max(0.1, Math.min(1, Math.round(num * 20) / 20));
}

/**
 * Six original Web Audio alarm recipes (zero bundled MP3 files; works offline on
 * Web, Android APK, Windows EXE, and iOS IPA). Tuned for comfortable loudness and
 * scaled by the user's master `volume` slider (default 35%).
 */
export const TIMER_SOUND_PRESETS: Record<TimerSoundId, TimerSoundPreset> = {
  chime: {
    id: "chime",
    label: "Studio Chime",
    description: "Clear 3-note cue built to cut through gym music",
    peak: 0.62,
    holdRatio: 0.48,
    timbre: "bright",
    tones: [
      { freq: 1175, dur: 0.16, offset: 0 },
      { freq: 880, dur: 0.15, offset: 0.21 },
      { freq: 1480, dur: 0.42, offset: 0.41 },
    ],
  },
  classic: {
    id: "classic",
    label: "Classic Trio",
    description: "Balanced 3-beep alert suited for headphones",
    peak: 0.34,
    holdRatio: 0.05,
    timbre: "sine",
    tones: [
      { freq: 784, dur: 0.15, offset: 0 },
      { freq: 784, dur: 0.15, offset: 0.23 },
      { freq: 1175, dur: 0.34, offset: 0.46 },
    ],
  },
  bell: {
    id: "bell",
    label: "Gym Bell",
    description: "Glassy two-strike chime with natural sustain",
    peak: 0.42,
    holdRatio: 0,
    timbre: "bell",
    tones: [
      { freq: 1397, dur: 0.78, offset: 0 },
      { freq: 1047, dur: 1.05, offset: 0.36 },
    ],
  },
  beep: {
    id: "beep",
    label: "Sport Watch",
    description: "Two crisp double-beeps like a track stopwatch",
    peak: 0.5,
    holdRatio: 0.64,
    timbre: "bright",
    tones: [
      { freq: 1568, dur: 0.07, offset: 0 },
      { freq: 1568, dur: 0.07, offset: 0.125 },
      { freq: 1568, dur: 0.07, offset: 0.38 },
      { freq: 1568, dur: 0.07, offset: 0.505 },
    ],
  },
  whistle: {
    id: "whistle",
    label: "Coach Whistle",
    description: "Two rising swept cues for high-energy sets",
    peak: 0.42,
    holdRatio: 0.42,
    timbre: "sine",
    tones: [
      { freq: 1100, dur: 0.15, offset: 0, glideTo: 1750 },
      { freq: 1280, dur: 0.32, offset: 0.21, glideTo: 2050 },
    ],
  },
  soft: {
    id: "soft",
    label: "Soft Chord",
    description: "Warm low rising triad for gentle, quiet alerts",
    peak: 0.32,
    holdRatio: 0,
    timbre: "sine",
    tones: [
      { freq: 587, dur: 0.4, offset: 0 },
      { freq: 740, dur: 0.4, offset: 0.18 },
      { freq: 880, dur: 0.78, offset: 0.36 },
    ],
  },
};

export const TIMER_SOUND_LIST: TimerSoundPreset[] = Object.values(TIMER_SOUND_PRESETS);

const HARMONIC_PROFILES: Record<"bright" | "bell", number[]> = {
  bright: [1, 0.55, 0.32, 0.18],
  bell: [1, 0.22, 0.48, 0.1, 0.28],
};

interface AudioSessionLike {
  type: "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";
}

type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

type NavigatorWithAudioSession = Navigator & {
  audioSession?: AudioSessionLike;
};

let sharedCtx: AudioContext | null = null;
let cachedWaveCtx: AudioContext | null = null;
let cachedWaves: Partial<Record<"bright" | "bell", PeriodicWave>> = {};
let sleepTimer: ReturnType<typeof setTimeout> | null = null;
let sleepTargetMs = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

function wakeContext(): AudioContext | null {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state !== "running") {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function scheduleAutoSuspend(secondsFromNow: number): void {
  const target = Date.now() + Math.max(0, secondsFromNow) * 1000 + 1200;
  if (sleepTimer && target <= sleepTargetMs) return;
  sleepTargetMs = target;
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = setTimeout(() => {
    sleepTimer = null;
    try {
      if (sharedCtx && sharedCtx.state === "running") {
        void sharedCtx.suspend().catch(() => {});
      }
    } catch {
      // Ignore browser policy errors
    }
  }, Math.max(100, target - Date.now()));
}

function applyTimbre(ctx: AudioContext, osc: OscillatorNode, timbre: "sine" | "bright" | "bell"): void {
  if (timbre === "sine") {
    osc.type = "sine";
    return;
  }
  if (typeof ctx.createPeriodicWave !== "function") {
    osc.type = "triangle";
    return;
  }
  if (cachedWaveCtx !== ctx) {
    cachedWaveCtx = ctx;
    cachedWaves = {};
  }
  let wave = cachedWaves[timbre];
  if (!wave) {
    const amps = HARMONIC_PROFILES[timbre];
    const real = new Float32Array(amps.length + 1);
    const imag = new Float32Array([0, ...amps]);
    wave = ctx.createPeriodicWave(real, imag);
    cachedWaves[timbre] = wave;
  }
  osc.setPeriodicWave(wave);
}

function scheduleTone(
  ctx: AudioContext,
  spec: TimerToneSpec,
  peak: number,
  holdRatio: number,
  timbre: "sine" | "bright" | "bell"
): number {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  applyTimbre(ctx, osc, timbre);

  const start = ctx.currentTime + Math.max(0, spec.offset);
  const dur = Math.max(0.04, spec.dur);
  osc.frequency.setValueAtTime(spec.freq, start);
  if (spec.glideTo && spec.glideTo > 0) {
    osc.frequency.linearRampToValueAtTime(spec.glideTo, start + dur);
  }

  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.01, peak), start + 0.018);
  if (holdRatio > 0) {
    gain.gain.setValueAtTime(Math.max(0.01, peak), start + dur * Math.min(0.92, holdRatio));
  }
  gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

  osc.start(start);
  osc.stop(start + dur + 0.04);
  return spec.offset + dur + 0.04;
}

export function isPlayOnSilentSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as NavigatorWithAudioSession;
  if (!nav.audioSession) return false;
  // Offer only on iOS/iPadOS Safari & PWA (native iOS shell keeps ambient so music mixes)
  if (isIOSRuntime()) return false;
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function applyPlayOnSilent(enabled: boolean): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as NavigatorWithAudioSession;
  if (!nav.audioSession) return;
  if (isIOSRuntime()) {
    try {
      nav.audioSession.type = "ambient";
    } catch {
      // Unsupported WebKit build
    }
    return;
  }
  if (!isPlayOnSilentSupported()) return;
  try {
    nav.audioSession.type = enabled ? "playback" : "ambient";
  } catch {
    try {
      nav.audioSession.type = "auto";
    } catch {
      // Ignore unsupported audioSession transitions
    }
  }
}

/**
 * Lazily pre-creates the AudioContext on idle so the first tap feels instantaneous.
 */
export function prepareTimerAudio(): void {
  if (typeof window === "undefined") return;
  const schedule = (fn: () => void) => {
    const win = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (typeof win.requestIdleCallback === "function") {
      win.requestIdleCallback(fn);
    } else {
      window.setTimeout(fn, 200);
    }
  };
  schedule(() => {
    try {
      getAudioContext();
    } catch {
      // Optional audio API
    }
  });
}

/**
 * Must be invoked inside a user gesture (set checkmark, Start Rest, preview click)
 * so iOS/Safari unlocks Web Audio before the end-of-rest tick arrives.
 */
export function unlockTimerAudio(): void {
  try {
    const ctx = wakeContext();
    if (ctx) scheduleAutoSuspend(0);
  } catch {
    // Non-fatal
  }
}

export interface AlarmManagerStatus {
  audio: "ready" | "suspended" | "unsupported";
  notifications: "granted" | "default" | "denied" | "unsupported";
  wakeLock: "supported" | "unsupported";
  vibration: "supported" | "unsupported";
}

export interface AlarmDispatchResult {
  soundPlayed: boolean;
  vibrated: boolean;
  notificationSent: boolean;
  audioState: "ready" | "suspended" | "unsupported";
}

export function getAlarmManagerStatus(): AlarmManagerStatus {
  if (typeof window === "undefined") {
    return {
      audio: "unsupported",
      notifications: "unsupported",
      wakeLock: "unsupported",
      vibration: "unsupported",
    };
  }
  const hasAudio = Boolean(window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext);
  const audio: AlarmManagerStatus["audio"] = !hasAudio
    ? "unsupported"
    : sharedCtx && sharedCtx.state === "running"
      ? "ready"
      : "suspended";

  const notifications: AlarmManagerStatus["notifications"] =
    typeof Notification === "undefined" ? "unsupported" : Notification.permission;

  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { wakeLock?: unknown }) : null;
  const wakeLock: AlarmManagerStatus["wakeLock"] = nav?.wakeLock ? "supported" : "unsupported";
  const vibration: AlarmManagerStatus["vibration"] =
    isAndroidRuntime() || isIOSRuntime() || (typeof navigator !== "undefined" && typeof navigator.vibrate === "function")
      ? "supported"
      : "unsupported";

  return { audio, notifications, wakeLock, vibration };
}

export async function requestAlarmNotificationPermission(): Promise<AlarmManagerStatus["notifications"]> {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  if (Notification.permission !== "default") {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function playTimerSound(soundId: TimerSoundId, volumeOverride?: number): boolean {
  try {
    const ctx = wakeContext();
    if (!ctx) return false;
    const preset = TIMER_SOUND_PRESETS[soundId] ?? TIMER_SOUND_PRESETS.soft;
    const vol = clampVolume(volumeOverride ?? loadTimerPrefs().volume);
    const scaledPeak = Math.max(0.03, Math.min(0.85, preset.peak * vol));
    let maxEnd = 0;
    for (const spec of preset.tones) {
      const end = scheduleTone(ctx, spec, scaledPeak, preset.holdRatio, preset.timbre);
      if (end > maxEnd) maxEnd = end;
    }
    scheduleAutoSuspend(maxEnd);
    return true;
  } catch {
    return false;
  }
}

export function playCountdownPip(enabled: boolean, volumeOverride?: number): void {
  if (!enabled) return;
  try {
    const ctx = wakeContext();
    if (!ctx) return;
    const vol = clampVolume(volumeOverride ?? loadTimerPrefs().volume);
    const scaledPeak = Math.max(0.025, Math.min(0.28, 0.22 * vol));
    const end = scheduleTone(ctx, { freq: 620, dur: 0.085, offset: 0 }, scaledPeak, 0, "sine");
    scheduleAutoSuspend(end);
  } catch {
    // Ignore autoplay/policy errors
  }
}

export function triggerTimerVibration(enabled: boolean): boolean {
  if (!enabled || typeof navigator === "undefined") return false;
  if (isAndroidRuntime() || isIOSRuntime()) {
    void triggerHaptic("success");
    // Double pulse inside native shell when vibration API is also available on Android
    if (isAndroidRuntime() && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate([180, 90, 220]);
      } catch {
        // Non-fatal
      }
    }
    return true;
  }
  if (typeof navigator.vibrate === "function") {
    try {
      return navigator.vibrate([180, 90, 180, 90, 240]);
    } catch {
      return false;
    }
  }
  return false;
}

export function notifyRestCompleteIfHidden(exerciseName?: string, force = false): boolean {
  if (typeof document === "undefined" || (!force && !document.hidden)) return false;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
  try {
    const body = exerciseName
      ? `Rest finished after ${exerciseName}. Ready for your next set.`
      : "Rest is over. Ready for your next set.";
    const note = new Notification("Lakzee Fitness · Rest Complete", {
      body,
      tag: "lakzee-rest-timer",
    });
    note.onclick = () => {
      try {
        window.focus();
        note.close();
      } catch {
        // Non-fatal
      }
    };
    return true;
  } catch {
    return false;
  }
}

export function fireRestAlarm(
  prefs: TimerAlarmPrefs,
  exerciseName?: string,
  options?: { allowAudio?: boolean; allowNotification?: boolean; forceNotification?: boolean }
): AlarmDispatchResult {
  const allowAudio = options?.allowAudio !== false;
  const allowNotification = options?.allowNotification !== false;
  let soundPlayed = false;
  if (allowAudio && prefs.soundEnabled) {
    applyPlayOnSilent(prefs.playOnSilent);
    soundPlayed = playTimerSound(prefs.soundId, prefs.volume);
  }
  const vibrated = allowAudio ? triggerTimerVibration(prefs.vibrate) : false;
  const notificationSent = allowNotification
    ? notifyRestCompleteIfHidden(exerciseName, Boolean(options?.forceNotification))
    : false;
  if (allowNotification && isWindowsRuntime()) {
    const body = exerciseName
      ? `Rest finished after ${exerciseName}. Ready for your next set.`
      : "Rest is over. Ready for your next set.";
    void showWindowsRestToast("Lakzee Fitness · Rest Complete", body, prefs.soundEnabled);
  }
  return {
    soundPlayed,
    vibrated,
    notificationSent,
    audioState: getAlarmManagerStatus().audio,
  };
}

const PREFS_LISTENERS = new Set<() => void>();

export function loadTimerPrefs(): TimerAlarmPrefs {
  if (typeof window === "undefined") return DEFAULT_TIMER_PREFS;
  try {
    const raw = window.localStorage.getItem(TIMER_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_TIMER_PREFS;
    const parsed = JSON.parse(raw) as Partial<TimerAlarmPrefs>;
    const soundId: TimerSoundId =
      parsed.soundId && Object.hasOwn(TIMER_SOUND_PRESETS, parsed.soundId)
        ? parsed.soundId
        : DEFAULT_TIMER_PREFS.soundId;
    return {
      soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : DEFAULT_TIMER_PREFS.soundEnabled,
      soundId,
      volume: clampVolume(parsed.volume),
      countdownTicks:
        typeof parsed.countdownTicks === "boolean" ? parsed.countdownTicks : DEFAULT_TIMER_PREFS.countdownTicks,
      vibrate: typeof parsed.vibrate === "boolean" ? parsed.vibrate : DEFAULT_TIMER_PREFS.vibrate,
      flashScreen: typeof parsed.flashScreen === "boolean" ? parsed.flashScreen : DEFAULT_TIMER_PREFS.flashScreen,
      playOnSilent: typeof parsed.playOnSilent === "boolean" ? parsed.playOnSilent : DEFAULT_TIMER_PREFS.playOnSilent,
    };
  } catch {
    return DEFAULT_TIMER_PREFS;
  }
}

export function saveTimerPrefs(patch: Partial<TimerAlarmPrefs>): TimerAlarmPrefs {
  const next: TimerAlarmPrefs = { ...loadTimerPrefs(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TIMER_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage quota full or unavailable
    }
    applyPlayOnSilent(next.playOnSilent);
    PREFS_LISTENERS.forEach((cb) => cb());
  }
  return next;
}

export function subscribeTimerPrefs(cb: () => void): () => void {
  PREFS_LISTENERS.add(cb);
  if (typeof window === "undefined") {
    return () => {
      PREFS_LISTENERS.delete(cb);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === TIMER_PREFS_STORAGE_KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    PREFS_LISTENERS.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}
