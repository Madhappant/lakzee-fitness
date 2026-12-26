"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Flame,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Plus,
  Timer,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  applyWorkoutToRoutine,
  fetchMyExerciseHistory,
  saveMyWorkoutSession,
} from "@/lib/api/workouts";
import type {
  ExercisePersonalRecord,
  WorkoutSetLogRecord,
  WorkoutSetType,
  WorkoutWeightUnit,
} from "@/lib/api/types";
import {
  type ActiveWorkoutDraft,
  buildRoutineDiff,
  clearDraftSession,
  computeLiveTotals,
  formatDuration,
  fromKg,
  type LiveExerciseDraft,
  type LiveSetDraft,
  makeClientId,
  normalizeExerciseKey,
  RIR_META,
  RPE_META,
  saveDraftSession,
  SET_TYPE_META,
  toKg,
} from "@/lib/fitness/workout-helpers";
import { triggerHaptic } from "@/lib/native/bridge";
import { unlockTimerAudio } from "@/lib/fitness/timer-audio";

interface LiveWorkoutLoggerProps {
  initialDraft: ActiveWorkoutDraft;
  onDraftChange: (draft: ActiveWorkoutDraft) => void;
  onOpenRestTimer: (exerciseName: string, seconds: number) => void;
  onFinished: (savedSessionId: string, newPrs: ExercisePersonalRecord[]) => void;
  onCancel: () => void;
}

const SET_TYPE_OPTIONS: WorkoutSetType[] = [
  "WORKING",
  "WARMUP",
  "DROP",
  "REST_PAUSE",
  "FAILURE",
  "TIMED",
  "CARDIO",
];

export function LiveWorkoutLogger({
  initialDraft,
  onDraftChange,
  onOpenRestTimer,
  onFinished,
  onCancel,
}: LiveWorkoutLoggerProps) {
  const [draft, setDraft] = useState<ActiveWorkoutDraft>(initialDraft);
  const [viewMode, setViewMode] = useState<"CARDS" | "LIST">("CARDS");
  const [elapsedSec, setElapsedSec] = useState(() =>
    Math.max(0, Math.round((Date.now() - new Date(initialDraft.startedAt).getTime()) / 1000))
  );
  const [openExerciseMenu, setOpenExerciseMenu] = useState<string | null>(null);
  const [openSetMenu, setOpenSetMenu] = useState<{ exKey: string; setKey: string } | null>(null);
  const [openEffortPicker, setOpenEffortPicker] = useState<{ exKey: string; setKey: string } | null>(null);
  const [prevMap, setPrevMap] = useState<Record<string, WorkoutSetLogRecord[]>>({});
  const [newExerciseName, setNewExerciseName] = useState("");
  const [isAddExerciseOpen, setIsAddExerciseOpen] = useState(false);

  // Finish modal state
  const [isFinishOpen, setIsFinishOpen] = useState(false);
  const [finishNotes, setFinishNotes] = useState("");
  const [finishBodyWeight, setFinishBodyWeight] = useState("");
  const [applyRoutineUpdate, setApplyRoutineUpdate] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false);

  const touchStartRef = useRef<{ x: number; exKey: string; setKey: string } | null>(null);
  const fetchedKeysRef = useRef<Set<string>>(new Set());

  // Persist draft on every mutation
  const updateDraft = (updater: (prev: ActiveWorkoutDraft) => ActiveWorkoutDraft) => {
    setDraft((prev) => {
      const next = updater(prev);
      saveDraftSession(next);
      onDraftChange(next);
      return next;
    });
  };

  // Live elapsed timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedSec(
        Math.max(0, Math.round((Date.now() - new Date(draft.startedAt).getTime()) / 1000))
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [draft.startedAt]);

  // Escape closes open overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenExerciseMenu(null);
        setOpenSetMenu(null);
        setOpenEffortPicker(null);
        if (isFinishOpen) setIsFinishOpen(false);
        if (isDiscardConfirmOpen) setIsDiscardConfirmOpen(false);
        if (isAddExerciseOpen) setIsAddExerciseOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFinishOpen, isDiscardConfirmOpen, isAddExerciseOpen]);

  // Fetch previous completed sets for pre-fill hints
  useEffect(() => {
    const keysToFetch = draft.exercises
      .map((e) => e.exerciseKey)
      .filter((k) => k && !fetchedKeysRef.current.has(k));
    if (keysToFetch.length === 0) return;

    for (const k of keysToFetch) {
      fetchedKeysRef.current.add(k);
    }

    let cancelled = false;
    void Promise.allSettled(
      keysToFetch.map(async (key) => {
        const res = await fetchMyExerciseHistory(key);
        return { key, lastSets: res.data?.lastSets ?? [] };
      })
    ).then((results) => {
      if (cancelled) return;
      const incoming: Record<string, WorkoutSetLogRecord[]> = {};
      for (const r of results) {
        if (r.status === "fulfilled" && r.value.lastSets.length > 0) {
          incoming[r.value.key] = r.value.lastSets;
        }
      }
      if (Object.keys(incoming).length > 0) {
        setPrevMap((prev) => ({ ...prev, ...incoming }));
        // Prefill zeroed weights/reps cleanly from previous session when not yet completed
        setDraft((prev) => {
          let changed = false;
          const nextExercises = prev.exercises.map((ex) => {
            const lastSets = incoming[ex.exerciseKey];
            if (!lastSets || lastSets.length === 0) return ex;
            const workingPrev = lastSets.filter((ls) => ls.setType !== "WARMUP");
            if (workingPrev.length === 0) return ex;
            const nextSets = ex.sets.map((s, idx) => {
              if (s.completed || s.weight > 0 || s.setType === "TIMED" || s.setType === "CARDIO") {
                return s;
              }
              const match = workingPrev[idx] ?? workingPrev[workingPrev.length - 1];
              if (!match?.weightKg) return s;
              changed = true;
              return {
                ...s,
                weight: fromKg(Number(match.weightKg), prev.unit),
                reps: match.reps ? Number(match.reps) : s.reps,
              };
            });
            return { ...ex, sets: nextSets };
          });
          if (!changed) return prev;
          const updated = { ...prev, exercises: nextExercises };
          saveDraftSession(updated);
          return updated;
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [draft.exercises]);

  const totals = useMemo(
    () => computeLiveTotals(draft.exercises, draft.unit),
    [draft.exercises, draft.unit]
  );

  const routineDiffs = useMemo(() => buildRoutineDiff(draft), [draft]);

  const progressPct =
    totals.totalSets > 0 ? Math.min(100, Math.round((totals.completedSets / totals.totalSets) * 100)) : 0;

  const toggleUnit = () => {
    updateDraft((prev) => {
      const nextUnit: WorkoutWeightUnit = prev.unit === "kg" ? "lb" : "kg";
      return {
        ...prev,
        unit: nextUnit,
        exercises: prev.exercises.map((ex) => ({
          ...ex,
          sets: ex.sets.map((s) => ({
            ...s,
            weight: s.weight > 0 ? fromKg(toKg(s.weight, prev.unit), nextUnit) : 0,
          })),
        })),
      };
    });
  };

  const toggleEffortMode = () => {
    updateDraft((prev) => ({
      ...prev,
      effortMode: prev.effortMode === "RIR" ? "RPE" : "RIR",
    }));
  };

  const updateSet = (
    exKey: string,
    setKey: string,
    patch: Partial<LiveSetDraft>
  ) => {
    updateDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.clientKey !== exKey
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s) => (s.clientKey === setKey ? { ...s, ...patch } : s)),
            }
      ),
    }));
  };

  const toggleSetComplete = (ex: LiveExerciseDraft, s: LiveSetDraft) => {
    const nextDone = !s.completed;
    updateSet(ex.clientKey, s.clientKey, {
      completed: nextDone,
      completedAt: nextDone ? new Date().toISOString() : null,
    });
    if (nextDone) {
      unlockTimerAudio();
      void triggerHaptic("light");
      onOpenRestTimer(ex.name, ex.restSeconds ?? 60);
    }
  };

  const renumber = (sets: LiveSetDraft[]) =>
    sets.map((s, idx) => ({ ...s, setNumber: idx + 1 }));

  const addSet = (exKey: string, type: WorkoutSetType = "WORKING", prepend = false) => {
    updateDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.clientKey !== exKey) return ex;
        const ref = ex.sets[ex.sets.length - 1];
        const newSet: LiveSetDraft = {
          clientKey: makeClientId("set"),
          setNumber: ex.sets.length + 1,
          setType: type,
          weight: type === "WARMUP" && ref?.weight ? Math.round((ref.weight * 0.5) / 2.5) * 2.5 : ref?.weight ?? 0,
          reps: ref?.reps ?? 10,
          repsPerSide: ref?.repsPerSide ?? false,
          durationSeconds: type === "TIMED" || type === "CARDIO" ? 45 : undefined,
          completed: false,
        };
        const nextSets = prepend ? [newSet, ...ex.sets] : [...ex.sets, newSet];
        return { ...ex, sets: renumber(nextSets) };
      }),
    }));
    setOpenExerciseMenu(null);
  };

  const duplicateSet = (exKey: string, setKey: string) => {
    updateDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => {
        if (ex.clientKey !== exKey) return ex;
        const idx = ex.sets.findIndex((s) => s.clientKey === setKey);
        if (idx === -1) return ex;
        const copy: LiveSetDraft = {
          ...ex.sets[idx],
          clientKey: makeClientId("set"),
          completed: false,
          completedAt: null,
        };
        const nextSets = [...ex.sets.slice(0, idx + 1), copy, ...ex.sets.slice(idx + 1)];
        return { ...ex, sets: renumber(nextSets) };
      }),
    }));
    setOpenSetMenu(null);
    toast.success("Set duplicated");
  };

  const deleteSetWithUndo = (exKey: string, setKey: string) => {
    const ex = draft.exercises.find((e) => e.clientKey === exKey);
    if (!ex || ex.sets.length <= 1) {
      toast.info("Keep at least 1 set or remove the exercise");
      return;
    }
    const idx = ex.sets.findIndex((s) => s.clientKey === setKey);
    if (idx === -1) return;
    const removed = ex.sets[idx];

    updateDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) =>
        item.clientKey !== exKey
          ? item
          : { ...item, sets: renumber(item.sets.filter((s) => s.clientKey !== setKey)) }
      ),
    }));
    setOpenSetMenu(null);

    toast("Set removed", {
      action: {
        label: "Undo",
        onClick: () => {
          updateDraft((prev) => ({
            ...prev,
            exercises: prev.exercises.map((item) => {
              if (item.clientKey !== exKey) return item;
              const nextSets = [...item.sets];
              nextSets.splice(Math.min(idx, nextSets.length), 0, removed);
              return { ...item, sets: renumber(nextSets) };
            }),
          }));
        },
      },
    });
  };

  const swapWithBackup = (ex: LiveExerciseDraft) => {
    if (!ex.backupExercise) return;
    const backup = ex.backupExercise;
    updateDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.map((item) =>
        item.clientKey !== ex.clientKey
          ? item
          : {
              ...item,
              exerciseId: backup.id,
              exerciseKey: normalizeExerciseKey(backup.name),
              name: backup.name,
              muscleGroup: backup.muscleGroup ?? item.muscleGroup,
              equipment: backup.equipment ?? item.equipment,
              backupExercise: {
                id: item.exerciseId || "",
                name: item.name,
                muscleGroup: item.muscleGroup ?? undefined,
                equipment: item.equipment ?? undefined,
              },
            }
      ),
    }));
    setOpenExerciseMenu(null);
    toast.success(`Swapped to ${backup.name}`);
  };

  const removeExercise = (exKey: string) => {
    updateDraft((prev) => ({
      ...prev,
      exercises: prev.exercises.filter((e) => e.clientKey !== exKey),
    }));
    setOpenExerciseMenu(null);
  };

  const addExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newExerciseName.trim();
    if (!name) return;
    const isTimed = /plank|hold|hang/i.test(name);
    updateDraft((prev) => ({
      ...prev,
      exercises: [
        ...prev.exercises,
        {
          clientKey: makeClientId("ex"),
          exerciseKey: normalizeExerciseKey(name),
          name,
          restSeconds: 90,
          sets: Array.from({ length: 3 }, (_, idx) => ({
            clientKey: makeClientId("set"),
            setNumber: idx + 1,
            setType: isTimed ? "TIMED" : "WORKING",
            weight: 0,
            reps: isTimed ? 1 : 10,
            repsPerSide: false,
            durationSeconds: isTimed ? 45 : undefined,
            completed: false,
          })),
        },
      ],
    }));
    setNewExerciseName("");
    setIsAddExerciseOpen(false);
  };

  const handleSaveSession = async () => {
    const flatSets = draft.exercises.flatMap((ex, orderIndex) =>
      ex.sets.map((s) => ({
        exerciseId: ex.exerciseId ?? undefined,
        exerciseKey: ex.exerciseKey,
        exerciseName: ex.name,
        muscleGroup: ex.muscleGroup ?? undefined,
        supersetGroup: ex.supersetGroup ?? undefined,
        orderIndex,
        setNumber: s.setNumber,
        setType: s.setType,
        weightKg: s.setType === "TIMED" || s.setType === "CARDIO" ? undefined : toKg(Number(s.weight || 0), draft.unit),
        unit: draft.unit,
        reps: s.setType === "TIMED" || s.setType === "CARDIO" ? undefined : Math.max(0, Math.round(Number(s.reps || 0))),
        repsPerSide: Boolean(s.repsPerSide),
        durationSeconds: s.durationSeconds !== undefined ? Math.max(0, Math.round(Number(s.durationSeconds))) : undefined,
        distanceMeters: s.distanceMeters ?? undefined,
        speedKph: s.speedKph ?? undefined,
        inclinePct: s.inclinePct ?? undefined,
        rpe: s.rpe ?? undefined,
        rir: s.rir ?? undefined,
        completed: Boolean(s.completed),
        completedAt: s.completedAt ?? undefined,
        notes: s.notes?.trim() || undefined,
      }))
    );

    if (flatSets.filter((s) => s.completed).length === 0) {
      toast.error("Complete at least one set before saving this workout.");
      return;
    }

    setIsSaving(true);
    try {
      const bw = finishBodyWeight.trim() ? Number(finishBodyWeight) : null;
      const res = await saveMyWorkoutSession({
        clientSessionId: draft.clientSessionId,
        sourceRoutineId: draft.sourceRoutineId ?? undefined,
        routineDayName: draft.routineDayName ?? undefined,
        title: draft.title,
        startedAt: draft.startedAt,
        endedAt: new Date().toISOString(),
        durationSeconds: elapsedSec,
        notes: finishNotes.trim() || undefined,
        bodyWeightKg: bw && Number.isFinite(bw) ? bw : undefined,
        effortMode: draft.effortMode,
        status: "COMPLETED",
        sets: flatSets,
      });

      const savedId = res.data.id;
      const newPrs = res.meta?.newPrs ?? [];

      if (applyRoutineUpdate && draft.sourceRoutineId && draft.routineDayName) {
        const routineExercises = draft.exercises
          .filter((ex) => Boolean(ex.exerciseId))
          .map((ex) => {
            const workingSets = ex.sets.filter((s) => s.setType !== "WARMUP");
            return {
              exerciseId: ex.exerciseId as string,
              sets: Math.max(1, workingSets.length || ex.sets.length),
              reps: ex.targetRepsLabel || String(workingSets[0]?.reps || 10),
              restSeconds: ex.restSeconds,
              supersetGroup: ex.supersetGroup || undefined,
              perSide: Boolean(ex.sets[0]?.repsPerSide),
              notes: ex.notes || undefined,
            };
          });
        if (routineExercises.length > 0) {
          await applyWorkoutToRoutine(savedId, {
            dayName: draft.routineDayName,
            exercises: routineExercises,
          });
        }
      }

      clearDraftSession();
      void triggerHaptic("success");
      toast.success(
        newPrs.length > 0
          ? `Workout saved! ${newPrs.length} new personal record${newPrs.length === 1 ? "" : "s"}!`
          : `Workout saved · ${totals.displayVolume.toLocaleString("en-IN")} ${draft.unit} total volume`,
        { duration: 5000 }
      );
      setIsFinishOpen(false);
      onFinished(savedId, newPrs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save workout session");
    } finally {
      setIsSaving(false);
    }
  };

  const renderPrevLabel = (exKey: string, idx: number) => {
    const hist = prevMap[exKey];
    if (!hist) return "-";
    const working = hist.filter((s) => s.setType !== "WARMUP");
    const match = working[idx] ?? working[working.length - 1];
    if (!match) return "-";
    if (match.setType === "TIMED" && match.durationSeconds) {
      return `${match.durationSeconds}s`;
    }
    if (!match.weightKg && !match.reps) return "-";
    return `${fromKg(Number(match.weightKg || 0), draft.unit)}×${match.reps ?? 0}`;
  };

  const renderEffortChip = (ex: LiveExerciseDraft, s: LiveSetDraft) => {
    const isRir = draft.effortMode === "RIR";
    const value = isRir ? s.rir : s.rpe;
    const metaList = isRir ? RIR_META : RPE_META;
    const found = metaList.find((m) => m.value === value);
    return (
      <button
        type="button"
        onClick={() =>
          setOpenEffortPicker(
            openEffortPicker?.setKey === s.clientKey ? null : { exKey: ex.clientKey, setKey: s.clientKey }
          )
        }
        aria-label={`Set ${draft.effortMode} for set ${s.setNumber}`}
        className={`min-h-[38px] w-full rounded-lg border text-[11px] font-mono-metric font-bold transition-surface focus-gold ${
          found ? found.tone : "bg-background border-border/70 text-muted-foreground hover:text-foreground"
        }`}
      >
        {value !== null && value !== undefined ? `${value}` : draft.effortMode}
      </button>
    );
  };

  return (
    <div className="space-y-5 pb-24">
      {/* Sticky Calm Session Progress Header */}
      <div className="sticky top-2 z-20 apple-glass-elevated border border-[#DBA12C]/35 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono-metric text-[color:var(--brand-accent-text)] font-bold">
              <Timer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{formatDuration(elapsedSec)}</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-foreground">
                {totals.completedSets}/{totals.totalSets} sets
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="text-foreground">
                {totals.displayVolume.toLocaleString("en-IN")} {draft.unit}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-foreground truncate mt-0.5">
              {draft.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={toggleUnit}
              className="min-h-[40px] px-2.5 rounded-xl bg-muted/60 hover:bg-muted border border-border text-xs font-mono-metric font-bold text-foreground focus-gold"
              aria-label={`Switch weight unit from ${draft.unit}`}
            >
              {draft.unit.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleEffortMode}
              className="min-h-[40px] px-2.5 rounded-xl bg-muted/60 hover:bg-muted border border-border text-xs font-mono-metric font-bold text-foreground focus-gold"
              aria-label={`Switch effort metric from ${draft.effortMode}`}
            >
              {draft.effortMode}
            </button>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === "CARDS" ? "LIST" : "CARDS"))}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-muted/60 hover:bg-muted border border-border text-foreground focus-gold"
              aria-label={`Switch to ${viewMode === "CARDS" ? "list" : "cards"} view`}
            >
              {viewMode === "CARDS" ? (
                <List className="w-4 h-4" aria-hidden="true" />
              ) : (
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsFinishOpen(true)}
              className="min-h-[40px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold flex items-center gap-1.5 gold-glow-sm active:scale-[0.98] transition-surface focus-gold"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Finish
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-1.5 rounded-full bg-muted/60 overflow-hidden">
          <div
            className="h-full origin-left bg-gradient-to-r from-[#DBA12C] to-[#F2C14E] transition-transform duration-300 ease-out"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </div>

      {/* Exercise Cards or Compact List */}
      <div className={viewMode === "CARDS" ? "space-y-4" : "space-y-2"}>
        {draft.exercises.map((ex, exIdx) => {
          const allDone = ex.sets.length > 0 && ex.sets.every((s) => s.completed);
          const isMenuOpen = openExerciseMenu === ex.clientKey;
          return (
            <div
              key={ex.clientKey}
              className={`glass-panel border transition-surface ${
                viewMode === "CARDS" ? "p-4 sm:p-5 rounded-2xl space-y-3" : "p-3 rounded-xl space-y-2"
              } ${allDone ? "border-[#DBA12C]/45 bg-[#DBA12C]/5" : "border-border/80"}`}
            >
              {/* Exercise Header */}
              <div className="flex items-start justify-between gap-2 relative">
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      exercises: prev.exercises.map((item) =>
                        item.clientKey === ex.clientKey
                          ? { ...item, collapsed: !item.collapsed }
                          : item
                      ),
                    }))
                  }
                  className="flex items-center gap-2.5 text-left min-w-0 flex-1 focus-gold rounded-lg"
                >
                  <span
                    className={`w-7 h-7 rounded-lg text-xs font-mono-metric font-black flex items-center justify-center shrink-0 ${
                      allDone
                        ? "bg-[#DBA12C] text-[#0A0A0C]"
                        : "bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)]"
                    }`}
                  >
                    {allDone ? <Check className="w-4 h-4" aria-hidden="true" /> : exIdx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-bold text-foreground text-sm sm:text-base truncate">
                        {ex.name}
                      </h3>
                      {ex.supersetGroup && (
                        <span className="text-[10px] font-mono-metric font-bold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
                          SS {ex.supersetGroup}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {[
                        ex.muscleGroup,
                        ex.targetRepsLabel ? `Target ${ex.targetRepsLabel}` : null,
                        ex.restSeconds ? `${ex.restSeconds}s rest` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Working exercise"}
                    </p>
                  </div>
                  {ex.collapsed ? (
                    <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setOpenExerciseMenu(isMenuOpen ? null : ex.clientKey)}
                  aria-label={`Options for ${ex.name}`}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 focus-gold"
                >
                  <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
                </button>

                {isMenuOpen && (
                  <div className="absolute right-0 top-11 z-30 w-52 apple-glass-elevated border border-border rounded-2xl shadow-xl p-1.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => addSet(ex.clientKey, "WARMUP", true)}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-muted/60 flex items-center gap-2"
                    >
                      <Flame className="w-3.5 h-3.5 text-sky-500" aria-hidden="true" /> Add Warm-up Set
                    </button>
                    <button
                      type="button"
                      onClick={() => addSet(ex.clientKey, "DROP")}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-muted/60 flex items-center gap-2"
                    >
                      <Plus className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" /> Add Drop Set
                    </button>
                    <button
                      type="button"
                      onClick={() => addSet(ex.clientKey, "FAILURE")}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-muted/60 flex items-center gap-2"
                    >
                      <Plus className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" /> Add Failure Set
                    </button>
                    {ex.backupExercise && (
                      <button
                        type="button"
                        onClick={() => swapWithBackup(ex)}
                        className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-muted/60 flex items-center gap-2"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                        Swap: {ex.backupExercise.name}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setOpenExerciseMenu(null);
                        onOpenRestTimer(ex.name, ex.restSeconds ?? 90);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-muted/60 flex items-center gap-2"
                    >
                      <Timer className="w-3.5 h-3.5" aria-hidden="true" /> Start Rest Timer
                    </button>
                    <button
                      type="button"
                      onClick={() => removeExercise(ex.clientKey)}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Remove Exercise
                    </button>
                  </div>
                )}
              </div>

              {ex.formCue && !ex.collapsed && (
                <p className="text-[11px] text-muted-foreground bg-muted/25 rounded-xl px-3 py-2 border border-border/40">
                  Cue: {ex.formCue}
                </p>
              )}

              {/* Sets Grid */}
              {!ex.collapsed && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-12 gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">
                    <div className="col-span-2">Set</div>
                    <div className="col-span-2 text-center hidden sm:block">Prev</div>
                    <div className="col-span-3 sm:col-span-2">{draft.unit.toUpperCase()}</div>
                    <div className="col-span-3 sm:col-span-2">Reps / s</div>
                    <div className="col-span-2 text-center">{draft.effortMode}</div>
                    <div className="col-span-2 text-right">Done</div>
                  </div>

                  {ex.sets.map((s, sIdx) => {
                    const meta = SET_TYPE_META[s.setType];
                    const isTimedOrCardio = s.setType === "TIMED" || s.setType === "CARDIO";
                    const setMenuVisible = openSetMenu?.setKey === s.clientKey;
                    const effortVisible = openEffortPicker?.setKey === s.clientKey;
                    return (
                      <div key={s.clientKey} className="relative space-y-1.5">
                        <div
                          onTouchStart={(e) => {
                            touchStartRef.current = {
                              x: e.touches[0].clientX,
                              exKey: ex.clientKey,
                              setKey: s.clientKey,
                            };
                          }}
                          onTouchEnd={(e) => {
                            const start = touchStartRef.current;
                            touchStartRef.current = null;
                            if (!start || start.setKey !== s.clientKey) return;
                            const deltaX = e.changedTouches[0].clientX - start.x;
                            if (deltaX < -75) deleteSetWithUndo(ex.clientKey, s.clientKey);
                            else if (deltaX > 75) duplicateSet(ex.clientKey, s.clientKey);
                          }}
                          className={`grid grid-cols-12 gap-1.5 items-center p-1.5 rounded-xl border transition-surface ${
                            s.completed
                              ? "bg-[#DBA12C]/12 border-[#DBA12C]/40"
                              : "bg-muted/20 border-border/50"
                          }`}
                        >
                          <div className="col-span-2">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenSetMenu(
                                  setMenuVisible ? null : { exKey: ex.clientKey, setKey: s.clientKey }
                                )
                              }
                              aria-label={`Set ${s.setNumber} type ${meta.label}`}
                              className={`min-h-[38px] w-full rounded-lg border text-[11px] font-mono-metric font-bold flex items-center justify-center gap-0.5 focus-gold ${meta.badgeClass}`}
                            >
                              <span>{s.setType === "WORKING" ? s.setNumber : meta.short}</span>
                              {s.repsPerSide && <span className="text-[9px]">/s</span>}
                            </button>
                          </div>

                          <div className="col-span-2 hidden sm:flex items-center justify-center text-[11px] font-mono-metric text-muted-foreground truncate">
                            {renderPrevLabel(ex.exerciseKey, sIdx)}
                          </div>

                          <div className="col-span-3 sm:col-span-2">
                            {isTimedOrCardio ? (
                              <span className="flex items-center justify-center min-h-[38px] text-[11px] font-mono-metric text-muted-foreground rounded-lg bg-muted/40">
                                BW
                              </span>
                            ) : (
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                value={s.weight === 0 ? "" : s.weight}
                                placeholder="0"
                                onChange={(e) =>
                                  updateSet(ex.clientKey, s.clientKey, {
                                    weight: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label={`Weight for ${ex.name} set ${s.setNumber}`}
                                className="w-full min-h-[38px] bg-background border border-border rounded-lg px-2 text-sm font-mono-metric font-bold text-foreground focus-gold outline-none"
                              />
                            )}
                          </div>

                          <div className="col-span-3 sm:col-span-2">
                            {isTimedOrCardio ? (
                              <input
                                type="number"
                                min="0"
                                value={s.durationSeconds ?? 0}
                                onChange={(e) =>
                                  updateSet(ex.clientKey, s.clientKey, {
                                    durationSeconds: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label={`Seconds for ${ex.name} set ${s.setNumber}`}
                                className="w-full min-h-[38px] bg-background border border-border rounded-lg px-2 text-sm font-mono-metric font-bold text-foreground focus-gold outline-none"
                              />
                            ) : (
                              <input
                                type="number"
                                min="0"
                                value={s.reps === 0 ? "" : s.reps}
                                placeholder="0"
                                onChange={(e) =>
                                  updateSet(ex.clientKey, s.clientKey, {
                                    reps: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                  })
                                }
                                aria-label={`Reps for ${ex.name} set ${s.setNumber}`}
                                className="w-full min-h-[38px] bg-background border border-border rounded-lg px-2 text-sm font-mono-metric font-bold text-foreground focus-gold outline-none"
                              />
                            )}
                          </div>

                          <div className="col-span-2">{renderEffortChip(ex, s)}</div>

                          <div className="col-span-2 flex justify-end">
                            <button
                              type="button"
                              onClick={() => toggleSetComplete(ex, s)}
                              aria-label={`Mark ${ex.name} set ${s.setNumber} ${s.completed ? "incomplete" : "complete"}`}
                              className={`min-w-[40px] min-h-[38px] flex items-center justify-center rounded-lg transition-surface focus-gold ${
                                s.completed
                                  ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                                  : "bg-muted text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Set Type Popover */}
                        {setMenuVisible && (
                          <div className="apple-glass-elevated border border-border rounded-2xl p-3 space-y-2 shadow-lg">
                            <div className="flex flex-wrap gap-1.5">
                              {SET_TYPE_OPTIONS.map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => {
                                    updateSet(ex.clientKey, s.clientKey, {
                                      setType: t,
                                      durationSeconds:
                                        t === "TIMED" || t === "CARDIO"
                                          ? s.durationSeconds ?? 45
                                          : s.durationSeconds,
                                    });
                                    setOpenSetMenu(null);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${SET_TYPE_META[t].badgeClass}`}
                                >
                                  {SET_TYPE_META[t].label}
                                </button>
                              ))}
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1 border-t border-border/60">
                              <button
                                type="button"
                                onClick={() => {
                                  updateSet(ex.clientKey, s.clientKey, {
                                    repsPerSide: !s.repsPerSide,
                                  });
                                  setOpenSetMenu(null);
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-muted text-foreground"
                              >
                                {s.repsPerSide ? "Disable Per-Side (×2)" : "Enable Per-Side (×2)"}
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicateSet(ex.clientKey, s.clientKey)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-muted text-foreground inline-flex items-center gap-1"
                              >
                                <Copy className="w-3 h-3" aria-hidden="true" /> Copy
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteSetWithUndo(ex.clientKey, s.clientKey)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" /> Delete
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Effort (RIR/RPE) Popover */}
                        {effortVisible && (
                          <div className="apple-glass-elevated border border-border rounded-2xl p-2.5 space-y-1.5 shadow-lg">
                            {(draft.effortMode === "RIR" ? RIR_META : RPE_META).map((m) => (
                              <button
                                key={m.value}
                                type="button"
                                onClick={() => {
                                  updateSet(
                                    ex.clientKey,
                                    s.clientKey,
                                    draft.effortMode === "RIR"
                                      ? { rir: m.value }
                                      : { rpe: m.value }
                                  );
                                  setOpenEffortPicker(null);
                                }}
                                className={`w-full text-left px-3 py-1.5 rounded-lg border text-[11px] font-semibold ${m.tone}`}
                              >
                                {m.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                updateSet(
                                  ex.clientKey,
                                  s.clientKey,
                                  draft.effortMode === "RIR" ? { rir: null } : { rpe: null }
                                );
                                setOpenEffortPicker(null);
                              }}
                              className="w-full text-left px-3 py-1.5 rounded-lg text-[11px] font-semibold text-muted-foreground hover:bg-muted/60"
                            >
                              Clear Rating
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => addSet(ex.clientKey, "WORKING")}
                    className="w-full min-h-[40px] rounded-xl border border-dashed border-border hover:border-[#DBA12C]/60 text-xs font-semibold text-muted-foreground hover:text-foreground inline-flex items-center justify-center gap-1.5 transition-colors focus-gold"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Set
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Exercise & Discard Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isAddExerciseOpen ? (
          <form onSubmit={addExercise} className="flex flex-1 min-w-[260px] gap-2">
            <input
              type="text"
              value={newExerciseName}
              onChange={(e) => setNewExerciseName(e.target.value)}
              placeholder="Exercise name (e.g. Cable Flye)"
              autoFocus
              className="flex-1 min-h-[44px] rounded-xl bg-background border border-border px-3.5 text-sm text-foreground focus-gold outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] text-[#0A0A0C] text-xs font-bold focus-gold"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setIsAddExerciseOpen(false)}
              className="min-h-[44px] px-3 rounded-xl bg-muted text-foreground text-xs font-semibold"
            >
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setIsAddExerciseOpen(true)}
            className="min-h-[44px] px-4 rounded-xl bg-muted/60 hover:bg-muted border border-border text-xs font-bold text-foreground inline-flex items-center gap-1.5 focus-gold"
          >
            <Plus className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
            Add Exercise
          </button>
        )}

        <button
          type="button"
          onClick={() => setIsDiscardConfirmOpen(true)}
          className="min-h-[44px] px-4 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold focus-gold"
        >
          Discard Session
        </button>
      </div>

      {/* Finish & Log Modal */}
      {isFinishOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Finish and Save Workout"
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-lg rounded-3xl border border-border/80 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="px-6 py-4 border-b border-border/70 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                <h3 className="font-bold text-lg text-foreground">Finish & Save Workout</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFinishOpen(false)}
                aria-label="Close finish modal"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-2xl bg-muted/30 border border-border/50">
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">Duration</div>
                  <div className="font-mono-metric font-extrabold text-base text-foreground mt-0.5">
                    {formatDuration(elapsedSec)}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-muted/30 border border-border/50">
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">Completed</div>
                  <div className="font-mono-metric font-extrabold text-base text-[color:var(--brand-accent-text)] mt-0.5">
                    {totals.completedSets}/{totals.totalSets}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-muted/30 border border-border/50">
                  <div className="text-[10px] font-bold uppercase text-muted-foreground">Volume</div>
                  <div className="font-mono-metric font-extrabold text-base text-foreground mt-0.5">
                    {totals.displayVolume.toLocaleString("en-IN")} {draft.unit}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="finish-bodyweight" className="text-xs font-bold text-foreground">
                  Body Weight (kg, optional)
                </label>
                <input
                  id="finish-bodyweight"
                  type="number"
                  step="0.1"
                  value={finishBodyWeight}
                  onChange={(e) => setFinishBodyWeight(e.target.value)}
                  placeholder="e.g. 74.5"
                  className="w-full min-h-[44px] rounded-xl bg-background border border-border px-3.5 text-sm text-foreground focus-gold outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="finish-notes" className="text-xs font-bold text-foreground">
                  Session Notes (optional)
                </label>
                <textarea
                  id="finish-notes"
                  rows={3}
                  value={finishNotes}
                  onChange={(e) => setFinishNotes(e.target.value)}
                  placeholder="Energy, pump, injuries, cues for next time..."
                  className="w-full rounded-xl bg-background border border-border px-3.5 py-2.5 text-sm text-foreground focus-gold outline-none resize-none"
                />
              </div>

              {routineDiffs.length > 0 && draft.sourceRoutineId && (
                <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#DBA12C]/10 border border-[#DBA12C]/35 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyRoutineUpdate}
                    onChange={(e) => setApplyRoutineUpdate(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#DBA12C]"
                  />
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-foreground">
                      Update &quot;{draft.routineDayName}&quot; routine with today&apos;s changes
                    </div>
                    <ul className="text-muted-foreground space-y-0.5">
                      {routineDiffs.map((d, i) => (
                        <li key={i}>
                          {d.label}: {d.detail}
                        </li>
                      ))}
                    </ul>
                  </div>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFinishOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-muted text-foreground text-xs font-bold"
                >
                  Keep Training
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveSession()}
                  className="min-h-[44px] px-5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold flex items-center gap-2 disabled:opacity-60 focus-gold"
                >
                  {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Save Workout
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discard Confirmation Modal */}
      {isDiscardConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Discard Active Workout"
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-sm rounded-3xl border border-border/80 p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-lg text-foreground">Discard this session?</h3>
            <p className="text-sm text-muted-foreground">
              Any unsaved sets logged in this draft will be cleared. Your saved history and PRs will stay untouched.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsDiscardConfirmOpen(false)}
                className="min-h-[44px] px-4 rounded-xl bg-muted text-foreground text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  clearDraftSession();
                  setIsDiscardConfirmOpen(false);
                  onCancel();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
