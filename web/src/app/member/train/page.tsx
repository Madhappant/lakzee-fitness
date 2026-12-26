"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Flame, HeartPulse, Play, X } from "lucide-react";
import { toast } from "sonner";
import BodyMap from "@/components/BodyMap";
import { MUSCLE_NAME } from "@/data/muscles";
import {
  type ActiveWorkoutDraft,
  makeClientId,
  normalizeExerciseKey,
  saveDraftSession,
} from "@/lib/fitness/workout-helpers";

const MUSCLE_EXERCISES: Record<string, Array<{ name: string; muscleGroup: string; sets: number; reps: number; restSeconds: number }>> = {
  chest: [
    { name: "Barbell Bench Press", muscleGroup: "Chest", sets: 3, reps: 8, restSeconds: 120 },
    { name: "Incline Dumbbell Press", muscleGroup: "Chest", sets: 3, reps: 10, restSeconds: 90 },
    { name: "Cable Chest Flye", muscleGroup: "Chest", sets: 3, reps: 12, restSeconds: 60 },
  ],
  "upper-back": [
    { name: "Barbell Bent-Over Row", muscleGroup: "Back", sets: 3, reps: 8, restSeconds: 120 },
    { name: "Lat Pulldown", muscleGroup: "Back", sets: 3, reps: 10, restSeconds: 90 },
    { name: "Seated Cable Row", muscleGroup: "Back", sets: 3, reps: 12, restSeconds: 60 },
  ],
  deltoids: [
    { name: "Overhead Shoulder Press", muscleGroup: "Shoulders", sets: 3, reps: 8, restSeconds: 90 },
    { name: "Dumbbell Lateral Raise", muscleGroup: "Shoulders", sets: 3, reps: 15, restSeconds: 60 },
  ],
  trapezius: [
    { name: "Dumbbell Shrug", muscleGroup: "Shoulders", sets: 3, reps: 12, restSeconds: 60 },
  ],
  biceps: [
    { name: "Dumbbell Bicep Curl", muscleGroup: "Biceps", sets: 3, reps: 10, restSeconds: 60 },
    { name: "Hammer Curl", muscleGroup: "Biceps", sets: 3, reps: 12, restSeconds: 60 },
  ],
  triceps: [
    { name: "Cable Tricep Pushdown", muscleGroup: "Triceps", sets: 3, reps: 12, restSeconds: 60 },
    { name: "Overhead Dumbbell Extension", muscleGroup: "Triceps", sets: 3, reps: 12, restSeconds: 60 },
  ],
  forearm: [
    { name: "Wrist Curl", muscleGroup: "Biceps", sets: 3, reps: 15, restSeconds: 45 },
  ],
  abs: [
    { name: "Plank", muscleGroup: "Core", sets: 3, reps: 1, restSeconds: 60 },
    { name: "Hanging Leg Raise", muscleGroup: "Core", sets: 3, reps: 12, restSeconds: 60 },
  ],
  obliques: [
    { name: "Russian Twist", muscleGroup: "Core", sets: 3, reps: 20, restSeconds: 45 },
  ],
  "lower-back": [
    { name: "Back Extension", muscleGroup: "Back", sets: 3, reps: 12, restSeconds: 60 },
  ],
  quadriceps: [
    { name: "Barbell Back Squat", muscleGroup: "Legs", sets: 3, reps: 8, restSeconds: 120 },
    { name: "Leg Press", muscleGroup: "Legs", sets: 3, reps: 12, restSeconds: 90 },
  ],
  hamstring: [
    { name: "Romanian Deadlift", muscleGroup: "Legs", sets: 3, reps: 10, restSeconds: 120 },
    { name: "Seated Leg Curl", muscleGroup: "Legs", sets: 3, reps: 12, restSeconds: 60 },
  ],
  gluteal: [
    { name: "Barbell Hip Thrust", muscleGroup: "Legs", sets: 3, reps: 10, restSeconds: 90 },
  ],
  calves: [
    { name: "Standing Calf Raise", muscleGroup: "Legs", sets: 4, reps: 15, restSeconds: 45 },
  ],
};

export default function MemberTrainPage() {
  const router = useRouter();
  const [selectedMuscles, setSelectedMuscles] = useState<string[]>([]);

  const toggleMuscle = (slug: string) => {
    setSelectedMuscles((prev) =>
      prev.includes(slug) ? prev.filter((m) => m !== slug) : [...prev, slug]
    );
  };

  const builtExercises = useMemo(() => {
    const out: Array<{ name: string; muscleGroup: string; sets: number; reps: number; restSeconds: number }> = [];
    const seen = new Set<string>();
    for (const slug of selectedMuscles) {
      const list = MUSCLE_EXERCISES[slug] ?? [];
      for (const ex of list) {
        if (!seen.has(ex.name)) {
          seen.add(ex.name);
          out.push(ex);
        }
      }
    }
    return out.slice(0, 8);
  }, [selectedMuscles]);

  const startDraftAndGo = (
    title: string,
    items: Array<{ name: string; muscleGroup: string; sets: number; reps: number; restSeconds: number; timed?: boolean }>
  ) => {
    const draft: ActiveWorkoutDraft = {
      clientSessionId: makeClientId("sess"),
      title,
      routineDayName: title,
      startedAt: new Date().toISOString(),
      effortMode: "RIR",
      unit: "kg",
      exercises: items.map((ex) => {
        const isTimed = Boolean(ex.timed) || /plank|hold|hang/i.test(ex.name);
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
    saveDraftSession(draft);
    toast.success(`Generated "${title}" with ${items.length} exercises`);
    router.push("/member/workout");
  };

  const handleContinue = () => {
    if (selectedMuscles.length === 0) {
      toast.info("Tap at least one muscle group on the body map first.");
      return;
    }
    const label = selectedMuscles
      .slice(0, 3)
      .map((s) => MUSCLE_NAME[s] || s)
      .join(" & ");
    startDraftAndGo(
      `${label} Focus`,
      builtExercises.length > 0
        ? builtExercises
        : [{ name: "Barbell Back Squat", muscleGroup: "Legs", sets: 3, reps: 10, restSeconds: 90 }]
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-10">
      <div className="space-y-1">
        <p className="font-mono-metric text-[11px] uppercase tracking-[0.2em] text-[color:var(--brand-accent-text)] font-bold">
          Step 1 of 2
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-foreground">
          Choose Your Focus
        </h1>
        <p className="text-sm text-muted-foreground">
          Tap the muscles you want to train on the front or back anatomy map.
        </p>
      </div>

      <BodyMap
        highlightedMuscles={selectedMuscles}
        onMuscleClick={toggleMuscle}
        showLabels={false}
        className="p-5 sm:p-6"
      />

      {/* Selected Muscle Chips */}
      <div className="flex flex-wrap items-center gap-2 min-h-[36px]">
        {selectedMuscles.length === 0 ? (
          <span className="text-xs text-muted-foreground">
            Tap any muscle group above to build a tailored session.
          </span>
        ) : (
          selectedMuscles.map((slug) => (
            <button
              key={slug}
              type="button"
              onClick={() => toggleMuscle(slug)}
              className="min-h-[36px] px-3 rounded-full bg-[#DBA12C]/18 border border-[#DBA12C]/45 text-foreground text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#DBA12C] hover:text-[#0A0A0C] transition-colors focus-gold"
            >
              <span>{MUSCLE_NAME[slug] || slug}</span>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ))
        )}
      </div>

      <button
        type="button"
        onClick={handleContinue}
        disabled={selectedMuscles.length === 0}
        className="w-full min-h-[54px] rounded-2xl bg-[#DBA12C] hover:bg-[#F2C14E] disabled:opacity-45 disabled:cursor-not-allowed text-[#0A0A0C] font-extrabold text-sm inline-flex items-center justify-center gap-2 gold-glow-sm active:scale-[0.98] transition-surface focus-gold"
      >
        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
        <span>
          {selectedMuscles.length === 0
            ? "Select muscles to continue"
            : `Continue · ${builtExercises.length} Exercise${builtExercises.length === 1 ? "" : "s"}`}
        </span>
        <ArrowRight className="w-4 h-4" aria-hidden="true" />
      </button>

      {/* Quick Starts */}
      <div className="space-y-2.5 pt-2">
        <p className="font-mono-metric text-[11px] uppercase tracking-[0.18em] text-muted-foreground font-bold">
          Or start with
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              startDraftAndGo("Warm-up & Mobility", [
                { name: "Shoulder Dislocates", muscleGroup: "Shoulders", sets: 2, reps: 12, restSeconds: 30 },
                { name: "World's Greatest Stretch", muscleGroup: "Full Body", sets: 2, reps: 8, restSeconds: 30 },
                { name: "Bodyweight Squat Hold", muscleGroup: "Legs", sets: 2, reps: 1, restSeconds: 30, timed: true },
              ])
            }
            className="glass-panel p-4 rounded-2xl border border-border/80 hover:border-[#DBA12C]/50 text-left space-y-2 transition-surface focus-gold"
          >
            <div className="w-9 h-9 rounded-xl bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)] flex items-center justify-center">
              <Flame className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="font-bold text-foreground text-sm">Warm-up</h2>
            <p className="text-xs text-muted-foreground">
              Mobility and joint activation before heavy lifting
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              startDraftAndGo("Cardio Conditioning", [
                { name: "Treadmill Run / Walk", muscleGroup: "Full Body", sets: 1, reps: 1, restSeconds: 60, timed: true },
                { name: "Stationary Bike Intervals", muscleGroup: "Legs", sets: 3, reps: 1, restSeconds: 60, timed: true },
              ])
            }
            className="glass-panel p-4 rounded-2xl border border-border/80 hover:border-[#DBA12C]/50 text-left space-y-2 transition-surface focus-gold"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <HeartPulse className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="font-bold text-foreground text-sm">Cardio</h2>
            <p className="text-xs text-muted-foreground">
              Run, bike, row or intervals tracked by duration
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
