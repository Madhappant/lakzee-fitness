"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  Bell,
  BellRing,
  CheckCircle2,
  Settings,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_TIMER_PREFS,
  fireRestAlarm,
  getAlarmManagerStatus,
  isPlayOnSilentSupported,
  loadTimerPrefs,
  playTimerSound,
  requestAlarmNotificationPermission,
  saveTimerPrefs,
  subscribeTimerPrefs,
  TIMER_SOUND_LIST,
  TIMER_SOUND_PRESETS,
  type TimerSoundId,
  unlockTimerAudio,
} from "@/lib/fitness/timer-audio";
import {
  getNativeAlarmStatus,
  type NativeAlarmStatus,
  openNativeAlarmSettings,
  requestNativeAlarmPermissions,
  setNativeAlarmVolume,
} from "@/lib/native/alarm-bridge";

interface TimerSoundSettingsProps {
  compact?: boolean;
}

function getPrefsSnapshot(): string {
  return JSON.stringify(loadTimerPrefs());
}

function getServerPrefsSnapshot(): string {
  return JSON.stringify(DEFAULT_TIMER_PREFS);
}

const emptySubscribe = () => () => {};

export function TimerSoundSettings({ compact = false }: TimerSoundSettingsProps) {
  const rawPrefs = useSyncExternalStore(
    subscribeTimerPrefs,
    getPrefsSnapshot,
    getServerPrefsSnapshot
  );
  const prefs = JSON.parse(rawPrefs) as typeof DEFAULT_TIMER_PREFS;
  const showPlayOnSilent = useSyncExternalStore(
    emptySubscribe,
    () => isPlayOnSilentSupported(),
    () => false
  );
  const [notifOverride, setNotifOverride] = useState<string | null>(null);
  const [nativeStatus, setNativeStatus] = useState<NativeAlarmStatus | null>(null);
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);

  useEffect(() => {
    if (!isClient) return;
    let active = true;
    void getNativeAlarmStatus().then((status) => {
      if (active && status) setNativeStatus(status);
    });
    return () => {
      active = false;
    };
  }, [isClient]);

  const alarmStatus = isClient ? getAlarmManagerStatus() : null;
  const notifState = notifOverride ?? nativeStatus?.notifications ?? alarmStatus?.notifications ?? "unsupported";
  const exactState = nativeStatus?.exactAlarm ?? null;

  const selectSound = (soundId: TimerSoundId) => {
    unlockTimerAudio();
    saveTimerPrefs({ soundId, soundEnabled: true });
    playTimerSound(soundId, prefs.volume);
  };

  const handleVolumeChange = (nextPct: number) => {
    const vol = Math.max(0.1, Math.min(1, Math.round(nextPct / 5) * 0.05));
    saveTimerPrefs({ volume: vol });
    setNativeAlarmVolume(Math.round(vol * 100));
  };

  const toggle = (key: "soundEnabled" | "countdownTicks" | "vibrate" | "flashScreen" | "playOnSilent") => {
    unlockTimerAudio();
    saveTimerPrefs({ [key]: !prefs[key] });
  };

  const handleEnableAlerts = async () => {
    unlockTimerAudio();
    if (nativeStatus) {
      const result = await requestNativeAlarmPermissions();
      if (result) setNotifOverride(result);
      const refreshed = await getNativeAlarmStatus();
      if (refreshed) setNativeStatus(refreshed);
      if (refreshed?.notifications === "granted") {
        toast.success("Native rest alerts enabled");
      } else {
        toast.info("Confirm notification access in your device prompt or settings");
      }
      return;
    }
    const result = await requestAlarmNotificationPermission();
    setNotifOverride(result);
    if (result === "granted") {
      toast.success("Background rest alerts enabled");
    } else if (result === "denied") {
      toast.info("Browser alerts are blocked in site settings — in-app sound & flash still work");
    }
  };

  const handleOpenSettings = async () => {
    unlockTimerAudio();
    await openNativeAlarmSettings();
  };

  const handleTestAlarm = () => {
    unlockTimerAudio();
    const res = fireRestAlarm({ ...prefs, soundEnabled: true });
    const label = TIMER_SOUND_PRESETS[prefs.soundId]?.label ?? "Studio Chime";
    if (res.soundPlayed) {
      toast.success(`Playing ${label} alarm`);
    } else if (res.audioState === "unsupported") {
      toast.error("Web Audio is not supported in this browser");
    } else {
      toast.info("Tap again to allow browser audio playback");
    }
  };

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
          {prefs.soundEnabled ? (
            <Volume2 className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
          ) : (
            <VolumeX className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          )}
          <span>Alarm Sound</span>
        </div>
        <button
          type="button"
          onClick={handleTestAlarm}
          className="min-h-[44px] px-3 rounded-xl bg-[#DBA12C]/15 hover:bg-[#DBA12C]/25 border border-[#DBA12C]/35 text-xs font-bold text-[color:var(--brand-accent-text)] inline-flex items-center gap-1.5 whitespace-nowrap focus-gold"
        >
          <Bell className="w-3.5 h-3.5" aria-hidden="true" />
          Test Alarm
        </button>
      </div>

      {/* Sound Preset Chips */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {TIMER_SOUND_LIST.map((preset) => {
          const active = prefs.soundEnabled && prefs.soundId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => selectSound(preset.id)}
              aria-pressed={active}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-surface focus-gold ${
                active
                  ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C] font-bold shadow-sm"
                  : "bg-secondary/70 hover:bg-secondary border-border text-foreground"
              }`}
            >
              <div className="text-xs font-bold leading-tight truncate">{preset.label}</div>
              {!compact && (
                <div
                  className={`text-[10px] leading-snug mt-0.5 line-clamp-1 ${
                    active ? "text-[#0A0A0C]/80" : "text-muted-foreground"
                  }`}
                >
                  {preset.description}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Alert Volume Slider */}
      <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5">
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className="text-muted-foreground">Alarm Volume</span>
          <span className="font-mono-metric text-[color:var(--brand-accent-text)]">
            {Math.round(prefs.volume * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(prefs.volume * 100)}
          aria-label="Alarm volume"
          onChange={(e) => handleVolumeChange(Number(e.target.value))}
          onPointerUp={() => {
            unlockTimerAudio();
            if (prefs.soundEnabled) playTimerSound(prefs.soundId, prefs.volume);
          }}
          className="w-full accent-[#DBA12C] min-h-[44px] cursor-pointer"
        />
      </div>

      {/* Alert Toggles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => toggle("soundEnabled")}
          aria-pressed={prefs.soundEnabled}
          className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-surface focus-gold ${
            prefs.soundEnabled
              ? "bg-[#DBA12C]/15 border-[#DBA12C]/45 text-[color:var(--brand-accent-text)]"
              : "bg-muted/40 border-border text-muted-foreground"
          }`}
        >
          {prefs.soundEnabled ? (
            <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">Sound</span>
        </button>

        <button
          type="button"
          onClick={() => toggle("countdownTicks")}
          aria-pressed={prefs.countdownTicks}
          className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-surface focus-gold ${
            prefs.countdownTicks
              ? "bg-[#DBA12C]/15 border-[#DBA12C]/45 text-[color:var(--brand-accent-text)]"
              : "bg-muted/40 border-border text-muted-foreground"
          }`}
        >
          <span className="font-mono-metric text-[11px]">3-2-1</span>
          <span className="truncate">Ticks</span>
        </button>

        <button
          type="button"
          onClick={() => toggle("vibrate")}
          aria-pressed={prefs.vibrate}
          className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-surface focus-gold ${
            prefs.vibrate
              ? "bg-[#DBA12C]/15 border-[#DBA12C]/45 text-[color:var(--brand-accent-text)]"
              : "bg-muted/40 border-border text-muted-foreground"
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Vibrate</span>
        </button>

        <button
          type="button"
          onClick={() => toggle("flashScreen")}
          aria-pressed={prefs.flashScreen}
          className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-surface focus-gold ${
            prefs.flashScreen
              ? "bg-[#DBA12C]/15 border-[#DBA12C]/45 text-[color:var(--brand-accent-text)]"
              : "bg-muted/40 border-border text-muted-foreground"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Flash</span>
        </button>
      </div>

      {/* Cross-Platform Alarm Manager Capability Check (Web, APK, EXE, IPA) */}
      {isClient && alarmStatus && (
        <div className="rounded-xl border border-border/70 bg-muted/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 font-mono-metric text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${alarmStatus.audio === "unsupported" ? "text-rose-500" : "text-emerald-500"}`}
                aria-hidden="true"
              />
              Audio: {alarmStatus.audio === "unsupported" ? "Unavailable" : "OK"}
            </span>
            {nativeStatus ? (
              <span>
                · {nativeStatus.platform === "android"
                  ? "APK AlarmManager"
                  : nativeStatus.platform === "ios"
                    ? "iOS Alerts"
                    : "WinRT Toast"}
              </span>
            ) : (
              <span>· Wake Lock: {alarmStatus.wakeLock === "supported" ? "OK" : "Off"}</span>
            )}
            <span>
              · Alerts:{" "}
              {notifState === "granted"
                ? "On"
                : notifState === "denied"
                  ? "Blocked"
                  : notifState === "default"
                    ? "Ask"
                    : "In-app"}
            </span>
            {nativeStatus?.platform === "android" && exactState && (
              <span>· Exact: {exactState === "granted" ? "On" : "Off"}</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {notifState === "default" && (
              <button
                type="button"
                onClick={() => void handleEnableAlerts()}
                className="min-h-[44px] px-3 rounded-lg bg-secondary border border-border hover:border-[#DBA12C]/50 text-foreground font-bold inline-flex items-center gap-1.5 whitespace-nowrap focus-gold"
              >
                <BellRing className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                Enable Alerts
              </button>
            )}
            {nativeStatus &&
              (nativeStatus.platform === "android" && exactState === "denied" ? (
                <button
                  type="button"
                  onClick={() => void handleOpenSettings()}
                  className="min-h-[44px] px-3 rounded-lg bg-secondary border border-border hover:border-[#DBA12C]/50 text-foreground font-bold inline-flex items-center gap-1.5 whitespace-nowrap focus-gold"
                >
                  <Settings className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                  Exact Alarm
                </button>
              ) : notifState === "denied" ? (
                <button
                  type="button"
                  onClick={() => void handleOpenSettings()}
                  className="min-h-[44px] px-3 rounded-lg bg-secondary border border-border hover:border-[#DBA12C]/50 text-foreground font-bold inline-flex items-center gap-1.5 whitespace-nowrap focus-gold"
                >
                  <Settings className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                  Settings
                </button>
              ) : null)}
          </div>
        </div>
      )}

      {showPlayOnSilent && (
        <button
          type="button"
          onClick={() => toggle("playOnSilent")}
          aria-pressed={prefs.playOnSilent}
          className={`w-full min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-surface focus-gold ${
            prefs.playOnSilent
              ? "bg-[#DBA12C]/15 border-[#DBA12C]/45 text-[color:var(--brand-accent-text)]"
              : "bg-muted/40 border-border text-muted-foreground"
          }`}
        >
          <span>Play through iPhone silent switch</span>
          <span className="font-mono-metric font-bold">{prefs.playOnSilent ? "ON" : "OFF"}</span>
        </button>
      )}
    </div>
  );
}
