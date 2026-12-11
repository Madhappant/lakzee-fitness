"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  Dumbbell,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  createCustomExercise,
  EXERCISE_DIFFICULTIES,
  EXERCISE_EQUIPMENT_TYPES,
  EXERCISE_ERAS,
  EXERCISE_MUSCLE_GROUPS,
  fetchExercises,
  saveMemberWorkout,
} from "@/lib/api/exercises";
import type {
  AssignedWorkoutDay,
  AssignedWorkoutExerciseItem,
  ExerciseDifficulty,
  ExerciseEquipment,
  ExerciseEra,
  ExerciseMuscleGroup,
  ExerciseRecord,
  MemberWorkoutRecord,
} from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";

const PLAN_PRESET_TITLES = [
  "Push / Pull / Legs",
  "Upper / Lower",
  "Fat Loss & Conditioning",
  "Classic Full Body",
] as const;

const DEFAULT_DAYS: AssignedWorkoutDay[] = [
  { dayName: "Day 1 - Push", exercises: [] },
  { dayName: "Day 2 - Pull", exercises: [] },
  { dayName: "Day 3 - Legs", exercises: [] },
];

interface ExercisePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  memberId: string;
  memberName: string;
  existingWorkout: MemberWorkoutRecord | null;
}

export function ExercisePickerModal({
  isOpen,
  onClose,
  memberId,
  memberName,
  existingWorkout,
}: ExercisePickerModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <ExercisePickerDialogContent
          key={`${memberId}-${existingWorkout?.updatedAt || "new"}`}
          onClose={onClose}
          memberId={memberId}
          memberName={memberName}
          existingWorkout={existingWorkout}
        />
      )}
    </AnimatePresence>
  );
}

function ExercisePickerDialogContent({
  onClose,
  memberId,
  memberName,
  existingWorkout,
}: Omit<ExercisePickerModalProps, "isOpen">) {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();

  const [planTitle, setPlanTitle] = useState(
    () =>
      existingWorkout && existingWorkout.assignedDays.length > 0
        ? existingWorkout.planTitle || "Push / Pull / Legs"
        : "Push / Pull / Legs"
  );
  const [days, setDays] = useState<AssignedWorkoutDay[]>(() =>
    existingWorkout && existingWorkout.assignedDays.length > 0
      ? existingWorkout.assignedDays.map((d) => ({
          dayName: d.dayName,
          exercises: d.exercises.map((item) => ({ ...item })),
        }))
      : DEFAULT_DAYS.map((d) => ({ dayName: d.dayName, exercises: [] }))
  );
  const [activeDayIndex, setActiveDayIndex] = useState(0);

  // Filters for Classic-to-Modern Exercise Library
  const [search, setSearch] = useState("");
  const [selectedEra, setSelectedEra] = useState<ExerciseEra | "">("");
  const [selectedMuscle, setSelectedMuscle] = useState<ExerciseMuscleGroup | "">("");
  const [selectedEquipment, setSelectedEquipment] = useState<ExerciseEquipment | "">("");

  // Inline custom exercise creator
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customForm, setCustomForm] = useState<{
    name: string;
    muscleGroup: ExerciseMuscleGroup;
    equipment: ExerciseEquipment;
    era: ExerciseEra;
    difficulty: ExerciseDifficulty;
    defaultSets: number;
    defaultReps: string;
    formCue: string;
  }>({
    name: "",
    muscleGroup: "Chest",
    equipment: "Barbell",
    era: "Modern Biomechanical",
    difficulty: "Intermediate",
    defaultSets: 3,
    defaultReps: "10-12",
    formCue: "",
  });

  const { data: exercisesRes, isLoading: loadingExercises } = useQuery({
    queryKey: [
      "exercises",
      activeBranchId,
      selectedMuscle,
      selectedEquipment,
      selectedEra,
      search,
    ],
    queryFn: () =>
      fetchExercises({
        muscleGroup: selectedMuscle,
        equipment: selectedEquipment,
        era: selectedEra,
        search,
      }),
  });

  const library: ExerciseRecord[] = useMemo(() => exercisesRes?.data ?? [], [exercisesRes?.data]);

  const activeDay = days[activeDayIndex] ?? days[0];

  const handleAddExerciseToDay = (ex: ExerciseRecord) => {
    setDays((prev) =>
      prev.map((day, idx) => {
        if (idx !== activeDayIndex) return day;
        const alreadyPresent = day.exercises.some((item) => item.exerciseId === ex.id);
        if (alreadyPresent) {
          toast.info(`"${ex.name}" is already in ${day.dayName}`);
          return day;
        }
        const nextItem: AssignedWorkoutExerciseItem = {
          exerciseId: ex.id,
          sets: ex.defaultSets || 3,
          reps: ex.defaultReps || "10-12",
          restSeconds: 90,
          notes: "",
          exercise: ex,
        };
        return {
          ...day,
          exercises: [...day.exercises, nextItem],
        };
      })
    );
  };

  const handleUpdateExerciseField = (
    exIndex: number,
    patch: Partial<AssignedWorkoutExerciseItem>
  ) => {
    setDays((prev) =>
      prev.map((day, idx) =>
        idx !== activeDayIndex
          ? day
          : {
              ...day,
              exercises: day.exercises.map((item, i) =>
                i === exIndex ? { ...item, ...patch } : item
              ),
            }
      )
    );
  };

  const handleRemoveExerciseFromDay = (exIndex: number) => {
    setDays((prev) =>
      prev.map((day, idx) =>
        idx !== activeDayIndex
          ? day
          : {
              ...day,
              exercises: day.exercises.filter((_, i) => i !== exIndex),
            }
      )
    );
  };

  const handleAddDay = () => {
    setDays((prev) => {
      const next = [...prev, { dayName: `Day ${prev.length + 1}`, exercises: [] }];
      setActiveDayIndex(next.length - 1);
      return next;
    });
  };

  const handleRenameDay = (idx: number, nextName: string) => {
    setDays((prev) =>
      prev.map((day, i) => (i === idx ? { ...day, dayName: nextName } : day))
    );
  };

  const handleRemoveDay = (idx: number) => {
    if (days.length <= 1) {
      toast.info("A workout routine requires at least one day.");
      return;
    }
    setDays((prev) => prev.filter((_, i) => i !== idx));
    setActiveDayIndex((curr) => Math.max(0, curr >= idx ? curr - 1 : curr));
  };

  const createExerciseMutation = useMutation({
    mutationFn: () => createCustomExercise(customForm),
    onSuccess: (res) => {
      const created = res.data;
      toast.success(`Added custom exercise "${created.name}"`);
      queryClient.invalidateQueries({ queryKey: ["exercises"] });
      handleAddExerciseToDay(created);
      setCustomForm({
        name: "",
        muscleGroup: "Chest",
        equipment: "Barbell",
        era: "Modern Biomechanical",
        difficulty: "Intermediate",
        defaultSets: 3,
        defaultReps: "10-12",
        formCue: "",
      });
      setShowCustomForm(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to add custom exercise");
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      saveMemberWorkout(memberId, {
        planTitle: planTitle.trim() || "Custom Workout Routine",
        assignedDays: days.map((day) => ({
          dayName: day.dayName.trim() || "Workout Day",
          exercises: day.exercises.map((item) => ({
            exerciseId: item.exerciseId,
            sets: Math.max(1, Number(item.sets) || 3),
            reps: String(item.reps || "10-12").trim(),
            ...(item.restSeconds !== undefined && item.restSeconds !== null
              ? { restSeconds: Math.max(0, Number(item.restSeconds) || 0) }
              : {}),
            ...(item.notes?.trim() ? { notes: item.notes.trim() } : {}),
          })),
        })),
      }),
    onSuccess: () => {
      toast.success(`Saved workout plan for ${memberName}`);
      queryClient.invalidateQueries({ queryKey: ["memberWorkout", memberId] });
      onClose();
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save member workout");
    },
  });

  const totalExercisesSelected = useMemo(
    () => days.reduce((acc, day) => acc + day.exercises.length, 0),
    [days]
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 safe-modal">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 bg-[#0A0A0C]/80 backdrop-blur-md"
        onClick={onClose}
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={`Assign workout plan for ${memberName}`}
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        transition={{ duration: 0.22 }}
        className="relative z-10 w-full max-w-6xl max-h-[92dvh] apple-glass-elevated rounded-3xl overflow-hidden flex flex-col shadow-2xl"
      >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-border shrink-0">
              <div className="min-w-0">
                <p className="font-mono-metric text-[10px] uppercase tracking-[0.2em] text-[#F2C14E]">
                  Classic-to-Modern Workout Builder
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-foreground truncate">
                  Assign Routine · {memberName}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomForm((prev) => !prev)}
                  className="touch-target px-3.5 py-2 rounded-xl border border-[#DBA12C]/35 bg-[#DBA12C]/12 text-[#F2C14E] hover:bg-[#DBA12C]/20 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-gold"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Custom Exercise</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="touch-target text-muted-foreground hover:text-foreground hover:bg-secondary rounded-full transition-colors focus-gold"
                  aria-label="Close exercise picker"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Optional Custom Exercise Quick Creator */}
            {showCustomForm && (
              <div className="px-4 sm:px-6 py-4 border-b border-border bg-secondary/40 shrink-0 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="font-mono-metric text-xs font-bold uppercase tracking-wider text-[#F2C14E]">
                    Add Custom Gym Exercise (Branch Library)
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCustomForm(false)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    placeholder="Exercise Name (e.g. Meadows Row)"
                    value={customForm.name}
                    onChange={(e) => setCustomForm((f) => ({ ...f, name: e.target.value }))}
                    className="bg-background border border-border rounded-xl px-3 py-2 text-sm text-foreground focus-gold"
                  />
                  <div className="relative">
                    <select
                      aria-label="Custom exercise muscle group"
                      value={customForm.muscleGroup}
                      onChange={(e) =>
                        setCustomForm((f) => ({ ...f, muscleGroup: e.target.value as ExerciseMuscleGroup }))
                      }
                      className="w-full bg-background border border-border rounded-xl pl-3 pr-8 py-2 text-sm text-foreground focus-gold appearance-none"
                    >
                      {EXERCISE_MUSCLE_GROUPS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                  <div className="relative">
                    <select
                      aria-label="Custom exercise era"
                      value={customForm.era}
                      onChange={(e) =>
                        setCustomForm((f) => ({ ...f, era: e.target.value as ExerciseEra }))
                      }
                      className="w-full bg-background border border-border rounded-xl pl-3 pr-8 py-2 text-sm text-foreground focus-gold appearance-none"
                    >
                      {EXERCISE_ERAS.map((era) => (
                        <option key={era} value={era}>
                          {era}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                  <div className="relative">
                    <select
                      aria-label="Custom exercise equipment"
                      value={customForm.equipment}
                      onChange={(e) =>
                        setCustomForm((f) => ({ ...f, equipment: e.target.value as ExerciseEquipment }))
                      }
                      className="w-full bg-background border border-border rounded-xl pl-3 pr-8 py-2 text-sm text-foreground focus-gold appearance-none"
                    >
                      {EXERCISE_EQUIPMENT_TYPES.map((eq) => (
                        <option key={eq} value={eq}>
                          {eq}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                  <div className="relative">
                    <select
                      aria-label="Custom exercise difficulty"
                      value={customForm.difficulty}
                      onChange={(e) =>
                        setCustomForm((f) => ({ ...f, difficulty: e.target.value as ExerciseDifficulty }))
                      }
                      className="w-full bg-background border border-border rounded-xl pl-3 pr-8 py-2 text-sm text-foreground focus-gold appearance-none"
                    >
                      {EXERCISE_DIFFICULTIES.map((diff) => (
                        <option key={diff} value={diff}>
                          {diff}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    aria-label="Custom exercise default sets"
                    value={customForm.defaultSets}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, defaultSets: Number(e.target.value) || 3 }))
                    }
                    placeholder="Sets"
                    className="bg-background border border-border rounded-xl px-3 py-2 text-sm text-foreground focus-gold"
                  />
                  <input
                    type="text"
                    aria-label="Custom exercise default reps"
                    value={customForm.defaultReps}
                    onChange={(e) => setCustomForm((f) => ({ ...f, defaultReps: e.target.value }))}
                    placeholder="Reps (e.g. 10-12)"
                    className="bg-background border border-border rounded-xl px-3 py-2 text-sm text-foreground focus-gold"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customForm.formCue}
                      onChange={(e) => setCustomForm((f) => ({ ...f, formCue: e.target.value }))}
                      placeholder="Coaching Form Cue..."
                      className="flex-1 min-w-0 bg-background border border-border rounded-xl px-3 py-2 text-sm text-foreground focus-gold"
                    />
                    <button
                      type="button"
                      disabled={
                        createExerciseMutation.isPending ||
                        !customForm.name.trim() ||
                        customForm.formCue.trim().length < 4
                      }
                      onClick={() => createExerciseMutation.mutate()}
                      className="px-4 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold disabled:opacity-50 shrink-0"
                    >
                      {createExerciseMutation.isPending ? "Adding..." : "Add"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Main Split Body */}
            <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12">
              {/* Left 7 Cols: Search & Filter Classic-to-Modern Library */}
              <div className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-border lg:min-h-0">
                <div className="p-4 border-b border-border space-y-3 shrink-0">
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      aria-label="Search exercise library"
                      placeholder="Search exercises (e.g. Arnold Press, Hack Squat, Pallof)..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full h-10 bg-background border border-border rounded-xl pl-10 pr-4 text-sm text-foreground focus-gold"
                    />
                  </div>

                  {/* Era Filter Pills (Classic -> Modern) */}
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by Exercise Era">
                    <button
                      type="button"
                      onClick={() => setSelectedEra("")}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                        selectedEra === ""
                          ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                          : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                      }`}
                    >
                      All Eras
                    </button>
                    {EXERCISE_ERAS.map((era) => (
                      <button
                        key={era}
                        type="button"
                        onClick={() => setSelectedEra(era)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                          selectedEra === era
                            ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                            : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                        }`}
                      >
                        {era}
                      </button>
                    ))}
                  </div>

                  {/* Muscle Group & Equipment Dropdowns */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="relative">
                      <select
                        aria-label="Filter by Muscle Group"
                        value={selectedMuscle}
                        onChange={(e) =>
                          setSelectedMuscle(e.target.value as ExerciseMuscleGroup | "")
                        }
                        className="w-full h-10 bg-background border border-border rounded-xl pl-3 pr-8 text-xs font-semibold text-foreground focus-gold appearance-none"
                      >
                        <option value="">All Muscle Groups</option>
                        {EXERCISE_MUSCLE_GROUPS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    </div>

                    <div className="relative">
                      <select
                        aria-label="Filter by Equipment"
                        value={selectedEquipment}
                        onChange={(e) =>
                          setSelectedEquipment(e.target.value as ExerciseEquipment | "")
                        }
                        className="w-full h-10 bg-background border border-border rounded-xl pl-3 pr-8 text-xs font-semibold text-foreground focus-gold appearance-none"
                      >
                        <option value="">All Equipment</option>
                        {EXERCISE_EQUIPMENT_TYPES.map((eq) => (
                          <option key={eq} value={eq}>
                            {eq}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                {/* Filtered Exercise Cards */}
                <div className="lg:flex-1 lg:overflow-y-auto custom-scrollbar p-4 space-y-2.5 max-h-[42vh] lg:max-h-none overflow-y-auto">
                  {loadingExercises ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-muted-foreground text-sm">
                      <Loader2 className="w-5 h-5 animate-spin text-[#DBA12C]" aria-hidden="true" />
                      <span>Loading Classic-to-Modern exercises...</span>
                    </div>
                  ) : library.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground text-sm">
                      No exercises match those filters. Try clearing Era or Muscle Group.
                    </div>
                  ) : (
                    library.map((ex) => {
                      const inActiveDay = activeDay?.exercises.some(
                        (item) => item.exerciseId === ex.id
                      );
                      return (
                        <div
                          key={ex.id}
                          className="p-3.5 rounded-2xl border border-border bg-secondary/35 hover:border-[#DBA12C]/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-sm text-foreground">{ex.name}</p>
                              <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-[#DBA12C]/15 text-[#F2C14E] border border-[#DBA12C]/30">
                                {ex.era}
                              </span>
                              <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary text-foreground/85 border border-border">
                                {ex.muscleGroup}
                              </span>
                              <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border">
                                {ex.equipment}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground leading-snug">
                              {ex.formCue}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAddExerciseToDay(ex)}
                            disabled={inActiveDay}
                            className={`touch-target shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-surface focus-gold ${
                              inActiveDay
                                ? "bg-secondary text-muted-foreground border border-border cursor-default"
                                : "bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C]"
                            }`}
                          >
                            {inActiveDay ? "Added" : `+ Add (${ex.defaultSets}×${ex.defaultReps})`}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right 5 Cols: Assigned Split Days & Custom Sets/Reps */}
              <div className="lg:col-span-5 flex flex-col lg:min-h-0 p-4 space-y-4">
                {/* Plan Title */}
                <div className="space-y-2 shrink-0">
                  <label className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground block">
                    Workout Plan Title
                  </label>
                  <input
                    type="text"
                    aria-label="Workout Plan Title"
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    placeholder="e.g. Push / Pull / Legs"
                    className="w-full h-10 bg-background border border-border rounded-xl px-3.5 text-sm font-semibold text-foreground focus-gold"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {PLAN_PRESET_TITLES.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setPlanTitle(preset)}
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-secondary/70 border border-border text-muted-foreground hover:text-[#F2C14E] hover:border-[#DBA12C]/35 transition-colors"
                      >
                        <Sparkles className="w-2.5 h-2.5 inline mr-1" aria-hidden="true" />
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Day Selector Tabs */}
                <div className="space-y-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                      Training Days ({days.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddDay}
                      className="text-xs font-semibold text-[#F2C14E] hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Day
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {days.map((day, idx) => (
                      <button
                        key={`${idx}-${day.dayName}`}
                        type="button"
                        onClick={() => setActiveDayIndex(idx)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                          idx === activeDayIndex
                            ? "bg-[#DBA12C]/20 text-[#F2C14E] border-[#DBA12C]/50"
                            : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                        }`}
                      >
                        {day.dayName} ({day.exercises.length})
                      </button>
                    ))}
                  </div>
                  {activeDay && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        aria-label="Active Day Name"
                        value={activeDay.dayName}
                        onChange={(e) => handleRenameDay(activeDayIndex, e.target.value)}
                        className="flex-1 h-9 bg-background border border-border rounded-lg px-3 text-xs font-semibold text-foreground focus-gold"
                        placeholder="Day Name"
                      />
                      {days.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDay(activeDayIndex)}
                          className="p-2 rounded-lg text-muted-foreground hover:text-[#EF4444] hover:bg-[#EF4444]/[0.14] transition-colors"
                          title="Remove Day"
                          aria-label={`Remove ${activeDay.dayName}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Selected Exercises List for Active Day */}
                <div className="flex-1 lg:overflow-y-auto custom-scrollbar space-y-2.5 min-h-[140px]">
                  {!activeDay || activeDay.exercises.length === 0 ? (
                    <div className="h-full min-h-[140px] rounded-2xl border border-dashed border-border flex flex-col items-center justify-center p-6 text-center text-muted-foreground">
                      <Dumbbell className="w-7 h-7 opacity-35 mb-2" aria-hidden="true" />
                      <p className="text-xs font-medium">
                        Select exercises from the library to add to {activeDay?.dayName || "this day"}.
                      </p>
                    </div>
                  ) : (
                    activeDay.exercises.map((item, exIdx) => (
                      <div
                        key={`${item.exerciseId}-${exIdx}`}
                        className="p-3 rounded-xl border border-border bg-secondary/45 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground truncate">
                              {item.exercise?.name || item.exerciseId}
                            </p>
                            {item.exercise && (
                              <p className="font-mono-metric text-[10px] text-[#F2C14E] mt-0.5">
                                {item.exercise.era} · {item.exercise.muscleGroup}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveExerciseFromDay(exIdx)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-[#EF4444] hover:bg-[#EF4444]/[0.14] transition-colors"
                            aria-label={`Remove ${item.exercise?.name || "exercise"}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="text-[10px] font-mono-metric uppercase text-muted-foreground block mb-0.5">
                              Sets
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={item.sets}
                              onChange={(e) =>
                                handleUpdateExerciseField(exIdx, {
                                  sets: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full h-8 bg-background border border-border rounded-lg px-2 font-mono-metric text-xs text-foreground focus-gold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-mono-metric uppercase text-muted-foreground block mb-0.5">
                              Reps
                            </label>
                            <input
                              type="text"
                              value={item.reps}
                              onChange={(e) =>
                                handleUpdateExerciseField(exIdx, { reps: e.target.value })
                              }
                              className="w-full h-8 bg-background border border-border rounded-lg px-2 font-mono-metric text-xs text-foreground focus-gold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-mono-metric uppercase text-muted-foreground block mb-0.5">
                              Rest (s)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={900}
                              value={item.restSeconds ?? 90}
                              onChange={(e) =>
                                handleUpdateExerciseField(exIdx, {
                                  restSeconds: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full h-8 bg-background border border-border rounded-lg px-2 font-mono-metric text-xs text-foreground focus-gold"
                            />
                          </div>
                        </div>

                        <input
                          type="text"
                          value={item.notes || ""}
                          onChange={(e) =>
                            handleUpdateExerciseField(exIdx, { notes: e.target.value })
                          }
                          placeholder="Optional coaching notes (tempo, RPE, drop set)..."
                          className="w-full h-8 bg-background border border-border rounded-lg px-2.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus-gold"
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Footer Save Bar */}
            <div className="px-4 sm:px-6 py-4 border-t border-border bg-secondary/35 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <p className="font-mono-metric text-xs text-muted-foreground">
                {days.length} {days.length === 1 ? "day" : "days"} ·{" "}
                <span className="text-[#F2C14E] font-bold">{totalExercisesSelected}</span>{" "}
                exercises assigned
              </p>
              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="touch-target px-4 py-2.5 rounded-xl border border-border bg-secondary text-foreground text-xs font-semibold hover:bg-secondary/80 focus-gold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                  className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold gold-glow-sm disabled:opacity-50 focus-gold"
                >
                  {saveMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="w-4 h-4" aria-hidden="true" />
                  )}
                  Save Workout Plan
                </button>
              </div>
            </div>
          </motion.div>
        </div>
  );
}
