"use client";

import React, { useSyncExternalStore } from "react";
import { Bell, Smartphone, Sparkles, Volume2, VolumeX } from "lucide-react";
import {
  DEFAULT_TIMER_PREFS,
  fireRestAlarm,
  isPlayOnSilentSupported,
  loadTimerPrefs,
  playTimerSound,
  saveTimerPrefs,
  subscribeTimerPrefs,
  TIMER_SOUND_LIST,
  type TimerSoundId,
  unlockTimerAudio,
} from "@/lib/fitness/timer-audio";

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

  const selectSound = (soundId: TimerSoundId) => {
    unlockTimerAudio();
    saveTimerPrefs({ soundId, soundEnabled: true });
    playTimerSound(soundId);
  };

  const toggle = (key: "soundEnabled" | "countdownTicks" | "vibrate" | "flashScreen" | "playOnSilent") => {
    unlockTimerAudio();
    saveTimerPrefs({ [key]: !prefs[key] });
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
          onClick={() => {
            unlockTimerAudio();
            fireRestAlarm({ ...prefs, soundEnabled: true });
          }}
          className="min-h-[44px] px-3 rounded-xl bg-[#DBA12C]/15 hover:bg-[#DBA12C]/25 border border-[#DBA12C]/35 text-xs font-bold text-[color:var(--brand-accent-text)] inline-flex items-center gap-1.5 whitespace-nowrap focus-gold"
        >
          <Bell className="w-3.5 h-3.5" aria-hidden="true" />
          Test Alarm
        </button>
      </div>

      {/* Sound Preset Chips */}
      <div className={`grid ${compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3"} gap-2`}>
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
