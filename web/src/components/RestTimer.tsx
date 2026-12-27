"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  ChevronDown,
  Minus,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  fireRestAlarm,
  loadTimerPrefs,
  playCountdownPip,
  prepareTimerAudio,
  unlockTimerAudio,
} from "@/lib/fitness/timer-audio";
import { TimerSoundSettings } from "@/components/member/TimerSoundSettings";
import { cancelNativeRestAlarm, scheduleNativeRestAlarm } from "@/lib/native/alarm-bridge";
import { isAndroidRuntime, isIOSRuntime } from "@/utils/platform";

interface RestTimerProps {
  initialSeconds?: number;
  isOpen: boolean;
  onClose: () => void;
  onComplete?: () => void;
  exerciseName?: string;
  /** Increment to force-restart the timer even when `isOpen` stays true. */
  triggerId?: number;
}

const MAX_REST_SECONDS = 3600;
const QUICK_DURATIONS = [30, 45, 60, 90, 120, 180, 300] as const;
const MAX_STALE_AUDIO_MOBILE_MS = 15_000;
const MAX_STALE_AUDIO_WEB_MS = 60_000;
const MAX_STALE_NOTIFICATION_MS = 10 * 60_000;

function readNowMs(): number {
  return Date.now();
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function RestTimer(props: RestTimerProps) {
  useEffect(() => {
    prepareTimerAudio();
  }, []);

  if (!props.isOpen) return null;

  const sessionKey = `${props.triggerId ?? 0}:${props.initialSeconds ?? 60}`;
  return <ActiveRestTimer key={sessionKey} {...props} />;
}

function ActiveRestTimer({
  initialSeconds = 60,
  onClose,
  onComplete,
  exerciseName,
}: RestTimerProps) {
  const clampedInitial = Math.min(MAX_REST_SECONDS, Math.max(5, Math.round(initialSeconds || 60)));

  const [totalSeconds, setTotalSeconds] = useState(clampedInitial);
  const [endsAtMs, setEndsAtMs] = useState<number | null>(() => readNowMs() + clampedInitial * 1000);
  const [pausedLeftMs, setPausedLeftMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => readNowMs());
  const [isReady, setIsReady] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [customSeconds, setCustomSeconds] = useState("");
  const [isFlashing, setIsFlashing] = useState(false);

  const lastPipSecRef = useRef<number | null>(null);
  const alarmFiredRef = useRef(false);
  const wasHiddenRef = useRef(false);
  const flashTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const onCompleteRef = useRef(onComplete);
  const exerciseNameRef = useRef(exerciseName);

  useEffect(() => {
    onCompleteRef.current = onComplete;
    exerciseNameRef.current = exerciseName;
  }, [onComplete, exerciseName]);

  const clearFlash = useCallback(() => {
    flashTimersRef.current.forEach((t) => clearTimeout(t));
    flashTimersRef.current = [];
    setIsFlashing(false);
  }, []);

  useEffect(() => {
    return () => {
      clearFlash();
    };
  }, [clearFlash]);

  const triggerScreenFlash = useCallback(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    clearFlash();
    const steps = [true, false, true, false];
    flashTimersRef.current = steps.map((on, idx) =>
      setTimeout(() => setIsFlashing(on), idx * 420)
    );
  }, [clearFlash]);

  // Sync native OS alarm (Android AlarmManager / iOS UNUserNotificationCenter) with live countdown
  useEffect(() => {
    if (endsAtMs === null || pausedLeftMs !== null || isReady) {
      cancelNativeRestAlarm();
      return;
    }
    const prefs = loadTimerPrefs();
    const body = exerciseName
      ? `Rest finished after ${exerciseName}. Ready for your next set.`
      : "Rest is over. Ready for your next set.";
    scheduleNativeRestAlarm({
      triggerAtMs: endsAtMs,
      title: "Lakzee Fitness · Rest Complete",
      body,
      soundId: prefs.soundId,
      sound: prefs.soundEnabled,
      vibrate: prefs.vibrate,
      volumePct: Math.round(prefs.volume * 100),
    });
    return () => {
      cancelNativeRestAlarm();
    };
  }, [endsAtMs, pausedLeftMs, isReady, exerciseName]);

  // Keep screen awake during active countdown on supported browsers/WebViews
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    let sentinel: { release: () => Promise<void> } | null = null;
    if (nav.wakeLock) {
      void nav.wakeLock
        .request("screen")
        .then((s) => {
          sentinel = s;
        })
        .catch(() => {});
    }
    return () => {
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, []);

  // Track hidden state and drift-free wall-clock ticks aligned to whole seconds relative to endsAtMs
  useEffect(() => {
    if (endsAtMs === null || pausedLeftMs !== null) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const evaluate = () => {
      const current = readNowMs();
      setNowMs(current);
      const remainingMs = endsAtMs - current;

      if (remainingMs <= 0) {
        if (!alarmFiredRef.current) {
          alarmFiredRef.current = true;
          setIsReady(true);
          const lateness = -remainingMs;
          const isMobileShell = isAndroidRuntime() || isIOSRuntime();
          const audioLimit = isMobileShell ? MAX_STALE_AUDIO_MOBILE_MS : MAX_STALE_AUDIO_WEB_MS;
          const allowAudio = !(wasHiddenRef.current && lateness > audioLimit);
          const allowNotification = !(wasHiddenRef.current && lateness > MAX_STALE_NOTIFICATION_MS);
          wasHiddenRef.current = false;

          const prefs = loadTimerPrefs();
          if (allowAudio || allowNotification) {
            fireRestAlarm(prefs, exerciseNameRef.current, { allowAudio, allowNotification });
          }
          if (allowAudio && prefs.flashScreen) {
            triggerScreenFlash();
          }
          onCompleteRef.current?.();
        }
        // Keep overtime clock (+MM:SS) crisp every second relative to endsAtMs
        const elapsedOver = current - endsAtMs;
        const nextDelay = 1000 - (elapsedOver % 1000) + 15;
        timer = setTimeout(evaluate, Math.max(200, nextDelay));
        return;
      }

      const secLeft = Math.ceil(remainingMs / 1000);
      if (secLeft <= 3 && secLeft >= 1 && lastPipSecRef.current !== secLeft) {
        lastPipSecRef.current = secLeft;
        const prefs = loadTimerPrefs();
        if (prefs.soundEnabled && prefs.countdownTicks) {
          playCountdownPip(true);
        }
      }

      const nextEdgeDelay = remainingMs % 1000 || 1000;
      timer = setTimeout(evaluate, Math.max(120, nextEdgeDelay + 15));
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        wasHiddenRef.current = true;
      } else {
        if (timer) clearTimeout(timer);
        evaluate();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    evaluate();
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [endsAtMs, pausedLeftMs, triggerScreenFlash]);

  const isPaused = pausedLeftMs !== null;
  const remainingMs = isPaused
    ? pausedLeftMs
    : endsAtMs !== null
      ? endsAtMs - nowMs
      : totalSeconds * 1000;

  const displayReady = isReady || (!isPaused && remainingMs <= 0);
  const secondsLeft = displayReady ? 0 : Math.max(0, Math.ceil(remainingMs / 1000));
  const overtimeSeconds =
    displayReady && endsAtMs !== null ? Math.max(0, Math.floor((nowMs - endsAtMs) / 1000)) : 0;

  const formattedTime = displayReady
    ? `+${formatClock(overtimeSeconds)}`
    : formatClock(secondsLeft);

  const ratio =
    totalSeconds > 0
      ? Math.max(0, Math.min(1, displayReady ? 1 : 1 - remainingMs / (totalSeconds * 1000)))
      : 1;

  const startFreshDuration = (durSec: number) => {
    unlockTimerAudio();
    clearFlash();
    if (durSec <= 0) {
      onClose();
      return;
    }
    const clamped = Math.min(MAX_REST_SECONDS, Math.max(5, Math.round(durSec)));
    const t = readNowMs();
    alarmFiredRef.current = false;
    lastPipSecRef.current = null;
    wasHiddenRef.current = false;
    setTotalSeconds(clamped);
    setEndsAtMs(t + clamped * 1000);
    setPausedLeftMs(null);
    setNowMs(t);
    setIsReady(false);
    setIsSheetOpen(false);
  };

  const adjustTime = (deltaSec: number) => {
    unlockTimerAudio();
    const t = readNowMs();
    if (isPaused) {
      const nextMs = Math.min(MAX_REST_SECONDS * 1000, Math.max(5000, pausedLeftMs + deltaSec * 1000));
      setPausedLeftMs(nextMs);
      if (nextMs > totalSeconds * 1000) setTotalSeconds(Math.ceil(nextMs / 1000));
      return;
    }
    if (displayReady) {
      if (deltaSec > 0) startFreshDuration(deltaSec);
      return;
    }
    const currentEnd = endsAtMs ?? t;
    const nextMs = Math.min(
      MAX_REST_SECONDS * 1000,
      Math.max(1000, currentEnd - t + deltaSec * 1000)
    );
    alarmFiredRef.current = false;
    lastPipSecRef.current = null;
    setEndsAtMs(t + nextMs);
    setNowMs(t);
    setIsReady(false);
    if (nextMs > totalSeconds * 1000) setTotalSeconds(Math.ceil(nextMs / 1000));
  };

  const togglePause = () => {
    unlockTimerAudio();
    if (displayReady) return;
    const t = readNowMs();
    if (isPaused) {
      setEndsAtMs(t + pausedLeftMs);
      setPausedLeftMs(null);
      setNowMs(t);
    } else {
      const left = Math.max(1000, (endsAtMs ?? t) - t);
      setPausedLeftMs(left);
      setEndsAtMs(null);
      setNowMs(t);
    }
  };

  const handleCustomApply = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customSeconds);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setCustomSeconds("");
    startFreshDuration(parsed);
  };

  return (
    <>
      {/* Accessible visual double-pulse border flash on rest completion */}
      {isFlashing && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[60] pointer-events-none border-[6px] border-[#F2C14E] bg-[#DBA12C]/18 transition-opacity duration-150"
        />
      )}

      <div className="fixed bottom-[calc(5.2rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md space-y-2 animate-in slide-in-from-bottom-5 duration-200">
        {/* Inline Duration & Alarm Sound Drawer */}
        {isSheetOpen && (
          <div
            role="dialog"
            aria-label="Rest timer duration and alarm settings"
            className="apple-glass-elevated border border-border rounded-2xl p-3.5 shadow-2xl space-y-3 max-h-[68vh] overflow-y-auto custom-scrollbar"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                <SlidersHorizontal className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                <span>Timer &amp; Alarm</span>
              </div>
              <button
                type="button"
                onClick={() => setIsSheetOpen(false)}
                aria-label="Close timer settings"
                className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground focus-gold"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Quick Duration Presets */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono-metric font-bold uppercase tracking-wider text-muted-foreground">
                Set Rest Time
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_DURATIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => startFreshDuration(sec)}
                    className={`min-h-[44px] rounded-xl font-mono-metric text-xs font-bold border transition-surface focus-gold ${
                      totalSeconds === sec && !displayReady
                        ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                        : "bg-secondary/70 hover:bg-secondary border-border text-foreground"
                    }`}
                  >
                    {sec < 60 ? `${sec}s` : `${sec / 60}m`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => startFreshDuration(0)}
                  className="min-h-[44px] rounded-xl font-mono-metric text-xs font-bold border border-border bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground focus-gold"
                >
                  Skip
                </button>
              </div>
              <form onSubmit={handleCustomApply} className="flex items-center gap-2 pt-1">
                <label htmlFor="custom-rest-sec" className="sr-only">
                  Custom rest seconds
                </label>
                <input
                  id="custom-rest-sec"
                  type="number"
                  min={5}
                  max={MAX_REST_SECONDS}
                  value={customSeconds}
                  onChange={(e) => setCustomSeconds(e.target.value)}
                  placeholder="Custom seconds (e.g. 75)"
                  className="flex-1 min-h-[44px] rounded-xl bg-background border border-border px-3 text-xs font-mono-metric text-foreground focus-gold outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold whitespace-nowrap focus-gold"
                >
                  Apply
                </button>
              </form>
            </div>

            <div className="border-t border-border/70 pt-3">
              <TimerSoundSettings compact />
            </div>
          </div>
        )}

        {/* Main Docked Timer Pill */}
        <div
          className={`apple-glass-elevated border shadow-[0_10px_35px_rgba(0,0,0,0.45)] rounded-2xl p-3 sm:p-4 text-foreground transition-colors ${
            displayReady ? "border-[#F2C14E] ring-2 ring-[#DBA12C]/45" : "border-[#DBA12C]/45"
          }`}
        >
          {/* Progress bar (GPU scaleX avoids layout recalculation) */}
          <div className="w-full bg-muted/60 h-2 rounded-full overflow-hidden mb-2.5 sm:mb-3">
            <div
              className="w-full h-full origin-left bg-gradient-to-r from-[#DBA12C] to-[#F2C14E] transition-transform duration-200 ease-out"
              style={{ transform: `scaleX(${ratio})` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* Tappable Clock Face -> Duration & Alarm Drawer */}
            <button
              type="button"
              onClick={() => {
                unlockTimerAudio();
                setIsSheetOpen((prev) => !prev);
              }}
              aria-expanded={isSheetOpen}
              aria-label={`${displayReady ? "Ready" : formattedTime}. Open timer duration and alarm settings`}
              className="flex items-center gap-2 sm:gap-3 min-w-0 min-h-[44px] rounded-xl px-1 -ml-1 hover:bg-muted/40 transition-surface focus-gold text-left"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#DBA12C]/15 border border-[#DBA12C]/30 hidden sm:flex items-center justify-center text-[color:var(--brand-accent-text)] font-bold shrink-0">
                <Bell className={`w-5 h-5 ${displayReady ? "animate-bounce" : ""}`} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-lg sm:text-2xl font-black font-mono-metric tracking-wider text-[color:var(--brand-accent-text)] leading-tight tabular-nums">
                  {formattedTime}
                </div>
                <div
                  role={displayReady ? "status" : undefined}
                  className="text-[11px] sm:text-xs text-muted-foreground truncate max-w-[104px] sm:max-w-[140px] inline-flex items-center gap-0.5"
                >
                  <span className="truncate">
                    {displayReady
                      ? "Ready · Overtime"
                      : isPaused
                        ? "Paused"
                        : exerciseName
                          ? `Rest · ${exerciseName}`
                          : "Rest Timer"}
                  </span>
                  <ChevronDown
                    className={`w-3 h-3 shrink-0 transition-transform ${isSheetOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </div>
              </div>
            </button>

            {/* Non-reflowing action row */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => adjustTime(-15)}
                className="min-h-[44px] min-w-[44px] px-1.5 sm:px-2 rounded-lg bg-muted/60 hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-surface flex items-center justify-center gap-0.5 focus-gold"
                aria-label="Subtract 15 seconds"
              >
                <Minus className="w-3 h-3" aria-hidden="true" />15s
              </button>
              <button
                type="button"
                onClick={() => adjustTime(15)}
                className="min-h-[44px] min-w-[44px] px-1.5 sm:px-2 rounded-lg bg-muted/60 hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition-surface flex items-center justify-center gap-0.5 focus-gold"
                aria-label="Add 15 seconds"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />15s
              </button>
              {displayReady ? (
                <span
                  aria-hidden="true"
                  className="min-h-[44px] min-w-[44px] rounded-lg invisible pointer-events-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={togglePause}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#DBA12C]/20 hover:bg-[#DBA12C]/30 text-[color:var(--brand-accent-text)] transition-surface focus-gold"
                  aria-label={isPaused ? "Resume timer" : "Pause timer"}
                  aria-pressed={isPaused}
                >
                  {isPaused ? (
                    <Play className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Pause className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[58px] sm:min-w-[66px] px-2.5 sm:px-3 rounded-lg bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold transition-surface focus-gold"
              >
                {displayReady ? "Dismiss" : "Skip"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
