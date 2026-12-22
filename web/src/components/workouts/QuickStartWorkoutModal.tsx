"use client";

import React, { useEffect, useState } from "react";
import { Dumbbell, Flame, Play, Plus, X } from "lucide-react";
import type { WorkoutWeightUnit } from "@/lib/api/types";
import {
  type ActiveWorkoutDraft,
  makeClientId,
  normalizeExerciseKey,
  STARTER_PLANS,
} from "@/lib/fitness/workout-helpers";

interface QuickStartWorkoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  unit: WorkoutWeightUnit;
  onStartDraft: (draft: ActiveWorkoutDraft) => void;
}

export function QuickStartWorkoutModal({
  isOpen,
  onClose,
  unit,
  onStartDraft,
}: QuickStartWorkoutModalProps) {
  const [customTitle, setCustomTitle] = useState("Freestyle Workout");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const startEmpty = () => {
    const draft: ActiveWorkoutDraft = {
      clientSessionId: makeClientId("sess"),
      title: customTitle.trim() || "Freestyle Workout",
      startedAt: new Date().toISOString(),
      effortMode: "RIR",
      unit,
      exercises: [
        {
          clientKey: makeClientId("ex"),
          exerciseKey: "barbell-bench-press",
          name: "Barbell Bench Press",
          muscleGroup: "Chest",
          restSeconds: 90,
          sets: [
            { clientKey: makeClientId("set"), setNumber: 1, setType: "WORKING", weight: 0, reps: 10, repsPerSide: false, completed: false },
            { clientKey: makeClientId("set"), setNumber: 2, setType: "WORKING", weight: 0, reps: 10, repsPerSide: false, completed: false },
            { clientKey: makeClientId("set"), setNumber: 3, setType: "WORKING", weight: 0, reps: 10, repsPerSide: false, completed: false },
          ],
        },
      ],
    };
    onStartDraft(draft);
    onClose();
  };

  const startStarter = (planId: string) => {
    const plan = STARTER_PLANS.find((p) => p.id === planId);
    if (!plan) return;
    const draft: ActiveWorkoutDraft = {
      clientSessionId: makeClientId("sess"),
      title: plan.title,
      routineDayName: plan.title,
      startedAt: new Date().toISOString(),
      effortMode: "RIR",
      unit,
      exercises: plan.exercises.map((ex) => {
        const isTimed = /plank|hold/i.test(ex.name);
        return {
          clientKey: makeClientId("ex"),
          exerciseKey: normalizeExerciseKey(ex.name),
          name: ex.name,
          muscleGroup: ex.muscleGroup,
          restSeconds: ex.restSeconds,
          targetRepsLabel: isTimed ? "45s" : String(ex.reps),
          sets: Array.from({ length: ex.sets }, (_, i) => ({
            clientKey: makeClientId("set"),
            setNumber: i + 1,
            setType: isTimed ? "TIMED" : "WORKING",
            weight: 0,
            reps: isTimed ? 1 : ex.reps,
            repsPerSide: false,
            durationSeconds: isTimed ? 45 : undefined,
            completed: false,
          })),
        };
      }),
    };
    onStartDraft(draft);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick Start Workout"
      className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
    >
      <div className="apple-glass-elevated w-full max-w-xl rounded-3xl border border-border/80 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-6 py-4 border-b border-border/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#DBA12C]/15 border border-[#DBA12C]/30 flex items-center justify-center text-[color:var(--brand-accent-text)]">
              <Flame className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-bold text-lg text-foreground">Quick Start Session</h2>
              <p className="text-xs text-muted-foreground">Start freestyle or pick a starter split</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick start modal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 focus-gold"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          <div className="p-4 rounded-2xl bg-muted/25 border border-border/60 space-y-3">
            <label htmlFor="quick-start-title" className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Freestyle Workout Name
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="quick-start-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Saturday Arms & Core"
                className="flex-1 min-h-[44px] rounded-xl bg-background border border-border px-3.5 text-sm text-foreground focus-gold outline-none"
              />
              <button
                type="button"
                onClick={startEmpty}
                className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold flex items-center justify-center gap-1.5 transition-surface active:scale-[0.98] focus-gold"
              >
                <Plus className="w-4 h-4" aria-hidden="true" /> Start Freestyle
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Starter Plans (Editable Live)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_PLANS.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => startStarter(plan.id)}
                  className="text-left p-4 rounded-2xl bg-card/70 hover:bg-muted/50 border border-border/70 hover:border-[#DBA12C]/50 transition-surface flex flex-col justify-between gap-3 focus-gold"
                >
                  <div>
                    <div className="flex items-center gap-2 text-foreground font-bold text-sm">
                      <Dumbbell className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                      <span>{plan.title}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{plan.subtitle}</p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-metric text-muted-foreground">
                    <span>{plan.exercises.length} exercises</span>
                    <span className="inline-flex items-center gap-1 font-bold text-[color:var(--brand-accent-text)]">
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" /> Start
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
