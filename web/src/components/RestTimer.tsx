"use client";

import React, { useEffect, useState, useRef } from "react";
import { Play, Pause, Plus, Minus, Bell } from "lucide-react";

interface RestTimerProps {
  initialSeconds?: number;
  isOpen: boolean;
  onClose: () => void;
  onComplete?: () => void;
  exerciseName?: string;
}

export default function RestTimer({
  initialSeconds = 60,
  isOpen,
  onClose,
  onComplete,
  exerciseName,
}: RestTimerProps) {
  const [totalSeconds, setTotalSeconds] = useState(initialSeconds);
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);
  const [overtimeSeconds, setOvertimeSeconds] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Store information from previous renders without setState in effect
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setTotalSeconds(initialSeconds);
      setSecondsLeft(initialSeconds);
      setOvertimeSeconds(0);
      setIsActive(true);
    }
  }

  // Play audio chime using Web Audio API (cross-browser, no audio files needed)
  const playBeep = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = audioContextRef.current || new AudioCtx();
      audioContextRef.current = ctx;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5 note
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5 note

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // Audio might be blocked by browser policy until interaction
    }
  };

  // Keep screen awake during rest countdown on supported browsers/WebViews
  useEffect(() => {
    if (!isOpen || typeof navigator === "undefined") return;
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
        .catch(() => {
          // Optional API
        });
    }
    return () => {
      if (sentinel) void sentinel.release().catch(() => {});
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isActive) return;
    const timeout = setTimeout(() => {
      if (secondsLeft > 1) {
        setSecondsLeft(secondsLeft - 1);
      } else if (secondsLeft === 1) {
        setSecondsLeft(0);
        playBeep();
        if (onComplete) onComplete();
      } else {
        setOvertimeSeconds((prev) => prev + 1);
      }
    }, 1000);

    return () => clearTimeout(timeout);
  }, [isOpen, isActive, secondsLeft, onComplete]);

  if (!isOpen) return null;

  const progressPct = totalSeconds > 0 ? ((totalSeconds - secondsLeft) / totalSeconds) * 100 : 0;
  const displayTotal = secondsLeft > 0 ? secondsLeft : overtimeSeconds;
  const minutes = Math.floor(displayTotal / 60);
  const remainderSeconds = displayTotal % 60;
  const formattedTime = `${secondsLeft <= 0 ? "+" : ""}${String(minutes).padStart(2, "0")}:${String(remainderSeconds).padStart(2, "0")}`;

  const adjustTime = (amount: number) => {
    setOvertimeSeconds(0);
    setSecondsLeft((prev) => {
      const next = Math.max(5, prev + amount);
      if (next > totalSeconds) setTotalSeconds(next);
      return next;
    });
  };

  const clampedProgress = Math.max(0, Math.min(1, progressPct / 100));

  return (
    <div className="fixed bottom-[calc(5.2rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md animate-in slide-in-from-bottom-5 duration-200">
      <div className="apple-glass-elevated border border-[#DBA12C]/45 shadow-[0_10px_35px_rgba(0,0,0,0.45)] rounded-2xl p-3 sm:p-4 text-foreground">
        {/* Progress bar (GPU scaleX avoids per-second width layout recalculation) */}
        <div className="w-full bg-muted/60 h-2 rounded-full overflow-hidden mb-2.5 sm:mb-3">
          <div
            className="w-full h-full origin-left bg-gradient-to-r from-[#DBA12C] to-[#F2C14E] transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${clampedProgress})` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#DBA12C]/15 border border-[#DBA12C]/30 hidden sm:flex items-center justify-center text-[color:var(--brand-accent-text)] font-bold shrink-0">
              <Bell className={`w-5 h-5 ${secondsLeft <= 0 ? "animate-bounce" : ""}`} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-lg sm:text-2xl font-black font-mono-metric tracking-wider text-[color:var(--brand-accent-text)] leading-tight">
                {formattedTime}
              </div>
              <div className="text-[11px] sm:text-xs text-muted-foreground truncate max-w-[100px] sm:max-w-[140px]">
                {secondsLeft <= 0 ? "Ready · Overtime" : exerciseName ? `Rest after ${exerciseName}` : "Rest Timer"}
              </div>
            </div>
          </div>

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
            <button
              type="button"
              onClick={() => setIsActive(!isActive)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#DBA12C]/20 hover:bg-[#DBA12C]/30 text-[color:var(--brand-accent-text)] transition-surface focus-gold"
              aria-label={isActive ? "Pause timer" : "Resume timer"}
            >
              {isActive ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-lg bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold transition-surface focus-gold"
            >
              Skip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
