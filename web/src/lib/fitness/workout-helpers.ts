import type {
  AssignedWorkoutDay,
  ExercisePersonalRecord,
  WorkoutEffortMode,
  WorkoutSetType,
  WorkoutWeightUnit,
} from "@/lib/api/types";

export const LB_TO_KG = 0.45359237;
export const DRAFT_STORAGE_KEY = "lakzee_active_workout_draft_v1";

export interface LiveSetDraft {
  clientKey: string;
  setNumber: number;
  setType: WorkoutSetType;
  weight: number;
  reps: number;
  repsPerSide: boolean;
  durationSeconds?: number;
  distanceMeters?: number;
  speedKph?: number;
  inclinePct?: number;
  rpe?: number | null;
  rir?: number | null;
  completed: boolean;
  completedAt?: string | null;
  notes?: string;
}

export interface LiveExerciseDraft {
  clientKey: string;
  exerciseId?: string | null;
  exerciseKey: string;
  name: string;
  muscleGroup?: string | null;
  equipment?: string | null;
  formCue?: string | null;
  supersetGroup?: string | null;
  restSeconds?: number;
  backupExercise?: { id: string; name: string; muscleGroup?: string; equipment?: string } | null;
  targetRepsLabel?: string;
  notes?: string;
  collapsed?: boolean;
  sets: LiveSetDraft[];
}

export interface ActiveWorkoutDraft {
  clientSessionId: string;
  sourceRoutineId?: string | null;
  routineDayName?: string | null;
  title: string;
  startedAt: string;
  effortMode: WorkoutEffortMode;
  unit: WorkoutWeightUnit;
  exercises: LiveExerciseDraft[];
  originalExercisesSnapshot?: Array<{
    exerciseId?: string | null;
    name: string;
    sets: number;
    reps: string;
    restSeconds?: number;
    supersetGroup?: string | null;
    perSide?: boolean;
  }>;
}

export interface RoutineDiffItem {
  kind: "ADDED" | "REMOVED" | "SETS_CHANGED" | "SWAPPED";
  label: string;
  detail: string;
}

export const SET_TYPE_META: Record<
  WorkoutSetType,
  { short: string; label: string; badgeClass: string; desc: string }
> = {
  WARMUP: {
    short: "W",
    label: "Warm-up",
    badgeClass: "bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30",
    desc: "Excluded from working volume & PRs",
  },
  WORKING: {
    short: "S",
    label: "Working",
    badgeClass: "bg-secondary text-foreground border-border",
    desc: "Standard working set",
  },
  DROP: {
    short: "D",
    label: "Drop set",
    badgeClass: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
    desc: "Immediate weight drop with minimal rest",
  },
  REST_PAUSE: {
    short: "RP",
    label: "Rest-pause",
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    desc: "Short intra-set pause to extend reps",
  },
  FAILURE: {
    short: "F",
    label: "To failure",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    desc: "Taken to momentary muscular failure",
  },
  TIMED: {
    short: "T",
    label: "Timed hold",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    desc: "Tracked in seconds (plank, hang, carry)",
  },
  CARDIO: {
    short: "C",
    label: "Cardio",
    badgeClass: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
    desc: "Time, distance, speed & incline",
  },
};

export const RIR_META: Array<{ value: number; label: string; tone: string }> = [
  { value: 0, label: "0 RIR · Failure, no reps left", tone: "bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40" },
  { value: 1, label: "1 RIR · Very hard, 1 rep left", tone: "bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/40" },
  { value: 2, label: "2 RIR · Sweet spot, 2 reps left", tone: "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40" },
  { value: 3, label: "3 RIR · Solid work, 3 reps left", tone: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  { value: 4, label: "4 RIR · Controlled, 4+ left", tone: "bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/40" },
  { value: 5, label: "5 RIR · Easy / warm-up effort", tone: "bg-muted text-muted-foreground border-border" },
];

export const RPE_META: Array<{ value: number; label: string; tone: string }> = [
  { value: 10, label: "10 RPE · Max effort", tone: "bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40" },
  { value: 9, label: "9 RPE · 1 rep in tank", tone: "bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/40" },
  { value: 8, label: "8 RPE · 2 reps in tank", tone: "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40" },
  { value: 7, label: "7 RPE · 3 reps in tank", tone: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  { value: 6, label: "6 RPE · Crisp & fast", tone: "bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/40" },
];

export const RECORD_TYPE_LABELS: Record<ExercisePersonalRecord["recordType"], string> = {
  BEST_WEIGHT: "Heaviest Weight",
  BEST_1RM: "Best Est. 1RM",
  BEST_VOLUME: "Best Set Volume",
  BEST_REPS: "Most Reps",
  BEST_TIME: "Longest Hold / Cardio",
};

export interface StarterPlanDefinition {
  id: string;
  title: string;
  subtitle: string;
  exercises: Array<{ name: string; muscleGroup: string; sets: number; reps: number; restSeconds: number }>;
}

export const STARTER_PLANS: StarterPlanDefinition[] = [
  {
    id: "ppl-push",
    title: "Push (Starter PPL)",
    subtitle: "Chest, Shoulders & Triceps",
    exercises: [
      { name: "Barbell Bench Press", muscleGroup: "Chest", sets: 3, reps: 8, restSeconds: 120 },
      { name: "Incline Dumbbell Press", muscleGroup: "Chest", sets: 3, reps: 10, restSeconds: 90 },
      { name: "Overhead Shoulder Press", muscleGroup: "Shoulders", sets: 3, reps: 8, restSeconds: 90 },
      { name: "Dumbbell Lateral Raise", muscleGroup: "Shoulders", sets: 3, reps: 15, restSeconds: 60 },
      { name: "Cable Tricep Pushdown", muscleGroup: "Triceps", sets: 3, reps: 12, restSeconds: 60 },
    ],
  },
  {
    id: "upper-lower",
    title: "Upper Body Strength",
    subtitle: "Balanced Upper/Lower split",
    exercises: [
      { name: "Barbell Bench Press", muscleGroup: "Chest", sets: 3, reps: 6, restSeconds: 120 },
      { name: "Barbell Bent-Over Row", muscleGroup: "Back", sets: 3, reps: 8, restSeconds: 120 },
      { name: "Seated Dumbbell Shoulder Press", muscleGroup: "Shoulders", sets: 3, reps: 10, restSeconds: 90 },
      { name: "Lat Pulldown", muscleGroup: "Back", sets: 3, reps: 10, restSeconds: 90 },
      { name: "Dumbbell Bicep Curl", muscleGroup: "Biceps", sets: 2, reps: 12, restSeconds: 60 },
    ],
  },
  {
    id: "full-body",
    title: "Full Body Foundation",
    subtitle: "Compound strength & conditioning",
    exercises: [
      { name: "Barbell Back Squat", muscleGroup: "Legs", sets: 3, reps: 8, restSeconds: 120 },
      { name: "Barbell Bench Press", muscleGroup: "Chest", sets: 3, reps: 8, restSeconds: 120 },
      { name: "Romanian Deadlift", muscleGroup: "Legs", sets: 3, reps: 10, restSeconds: 90 },
      { name: "Dumbbell Row", muscleGroup: "Back", sets: 3, reps: 10, restSeconds: 90 },
      { name: "Plank", muscleGroup: "Core", sets: 3, reps: 1, restSeconds: 60 },
    ],
  },
  {
    id: "five-by-five",
    title: "5x5 Classic Strength",
    subtitle: "Heavy barbell progressive overload",
    exercises: [
      { name: "Barbell Back Squat", muscleGroup: "Legs", sets: 5, reps: 5, restSeconds: 180 },
      { name: "Barbell Bench Press", muscleGroup: "Chest", sets: 5, reps: 5, restSeconds: 180 },
      { name: "Barbell Bent-Over Row", muscleGroup: "Back", sets: 5, reps: 5, restSeconds: 150 },
    ],
  },
];

export function normalizeExerciseKey(exerciseName: string): string {
  return (
    String(exerciseName || "")
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b\d+\s*[x×]\s*[\d\-+]+\b/gi, " ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "exercise"
  );
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function toKg(value: number, unit: WorkoutWeightUnit = "kg"): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return unit === "lb" ? Math.round(value * LB_TO_KG * 100) / 100 : value;
}

export function fromKg(valueKg: number, unit: WorkoutWeightUnit = "kg"): number {
  if (!Number.isFinite(valueKg) || valueKg <= 0) return 0;
  return unit === "lb" ? round1(valueKg / LB_TO_KG) : round1(valueKg);
}

export function estimate1RM(weightKg: number, reps: number): { avg: number; min: number; max: number } {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps <= 0) {
    return { avg: 0, min: 0, max: 0 };
  }
  const safeReps = Math.min(36, Math.max(1, Math.round(reps)));
  if (safeReps === 1) {
    const exact = round1(weightKg);
    return { avg: exact, min: exact, max: exact };
  }
  const epley = weightKg * (1 + safeReps / 30);
  const brzycki = weightKg / (1.0278 - 0.0278 * safeReps);
  const lombardi = weightKg * Math.pow(safeReps, 0.1);
  return {
    avg: round1((epley + brzycki + lombardi) / 3),
    min: round1(Math.min(epley, brzycki, lombardi)),
    max: round1(Math.max(epley, brzycki, lombardi)),
  };
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function makeClientId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function computeLiveTotals(exercises: LiveExerciseDraft[], unit: WorkoutWeightUnit = "kg") {
  let volumeKg = 0;
  let totalSets = 0;
  let completedSets = 0;
  for (const ex of exercises) {
    for (const s of ex.sets) {
      totalSets += 1;
      if (!s.completed) continue;
      completedSets += 1;
      if (s.setType === "WARMUP" || s.setType === "TIMED" || s.setType === "CARDIO") continue;
      const wKg = toKg(Number(s.weight || 0), unit);
      const reps = Math.max(0, Number(s.reps || 0)) * (s.repsPerSide ? 2 : 1);
      volumeKg += wKg * reps;
    }
  }
  return {
    volumeKg: round1(volumeKg),
    displayVolume: round1(fromKg(volumeKg, unit)),
    totalSets,
    completedSets,
  };
}

function parseLeadingReps(raw: string): number {
  const match = String(raw || "").match(/(\d+)/);
  return match ? Math.max(1, Number(match[1])) : 10;
}

export function buildDraftFromStructuredDay(
  day: AssignedWorkoutDay & { dayKey?: string },
  routineId?: string | null,
  unit: WorkoutWeightUnit = "kg"
): ActiveWorkoutDraft {
  const exercises: LiveExerciseDraft[] = (day.exercises || []).map((item) => {
    const name = item.exercise?.name || "Exercise";
    const defaultReps = parseLeadingReps(item.reps);
    const setCount = Math.max(1, item.sets || 3);
    const isTimed = /sec|min|plank|hold/i.test(`${name} ${item.reps}`);
    return {
      clientKey: makeClientId("ex"),
      exerciseId: item.exerciseId,
      exerciseKey: normalizeExerciseKey(name),
      name,
      muscleGroup: item.exercise?.muscleGroup ?? null,
      equipment: item.exercise?.equipment ?? null,
      formCue: item.exercise?.formCue ?? null,
      supersetGroup: (item as { supersetGroup?: string | null }).supersetGroup ?? null,
      restSeconds: item.restSeconds ?? 90,
      backupExercise: (item as { backupExercise?: LiveExerciseDraft["backupExercise"] }).backupExercise ?? null,
      targetRepsLabel: item.reps,
      notes: item.notes || "",
      sets: Array.from({ length: setCount }, (_, idx) => ({
        clientKey: makeClientId("set"),
        setNumber: idx + 1,
        setType: isTimed ? "TIMED" : "WORKING",
        weight: 0,
        reps: isTimed ? 1 : defaultReps,
        repsPerSide: Boolean((item as { perSide?: boolean }).perSide),
        durationSeconds: isTimed ? 45 : undefined,
        rir: (item as { targetRir?: number | null }).targetRir ?? null,
        rpe: (item as { targetRpe?: number | null }).targetRpe ?? null,
        completed: false,
      })),
    };
  });

  return {
    clientSessionId: makeClientId("sess"),
    sourceRoutineId: routineId ?? null,
    routineDayName: day.dayName,
    title: day.dayName,
    startedAt: new Date().toISOString(),
    effortMode: "RIR",
    unit,
    exercises,
    originalExercisesSnapshot: exercises.map((ex) => ({
      exerciseId: ex.exerciseId,
      name: ex.name,
      sets: ex.sets.length,
      reps: ex.targetRepsLabel || "10",
      restSeconds: ex.restSeconds,
      supersetGroup: ex.supersetGroup,
      perSide: ex.sets[0]?.repsPerSide,
    })),
  };
}

export function buildDraftFromTextDay(
  dayName: string,
  dayText: string,
  routineId?: string | null,
  unit: WorkoutWeightUnit = "kg"
): ActiveWorkoutDraft {
  const lines = String(dayText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/\brest\s*day\b/i.test(l));

  const exercises: LiveExerciseDraft[] = lines.map((line) => {
    const cleaned = line.replace(/^[•\-*]\s*/, "");
    const setsRepsMatch = cleaned.match(/(\d+)\s*[x×]\s*(\d+(?:\s*-\s*\d+)?)/i);
    const setCount = setsRepsMatch ? Math.min(12, Math.max(1, Number(setsRepsMatch[1]))) : 3;
    const targetReps = setsRepsMatch ? setsRepsMatch[2] : "10";
    const baseName = cleaned.split(/\s+[-–—]\s+\d+\s*[x×]/i)[0].trim() || cleaned;
    const isTimed = /plank|hold|hang|wall sit/i.test(baseName);
    return {
      clientKey: makeClientId("ex"),
      exerciseId: null,
      exerciseKey: normalizeExerciseKey(baseName),
      name: baseName,
      restSeconds: 60,
      targetRepsLabel: targetReps,
      sets: Array.from({ length: setCount }, (_, idx) => ({
        clientKey: makeClientId("set"),
        setNumber: idx + 1,
        setType: isTimed ? "TIMED" : "WORKING",
        weight: 0,
        reps: isTimed ? 1 : parseLeadingReps(targetReps),
        repsPerSide: false,
        durationSeconds: isTimed ? 45 : undefined,
        completed: false,
      })),
    };
  });

  return {
    clientSessionId: makeClientId("sess"),
    sourceRoutineId: routineId ?? null,
    routineDayName: dayName,
    title: dayName,
    startedAt: new Date().toISOString(),
    effortMode: "RIR",
    unit,
    exercises,
  };
}

export function buildRoutineDiff(draft: ActiveWorkoutDraft): RoutineDiffItem[] {
  const original = draft.originalExercisesSnapshot;
  if (!original || original.length === 0) return [];
  const diffs: RoutineDiffItem[] = [];
  const currentById = new Map(
    draft.exercises.filter((e) => e.exerciseId).map((e) => [e.exerciseId as string, e])
  );
  const originalIds = new Set(original.filter((o) => o.exerciseId).map((o) => o.exerciseId as string));

  for (const orig of original) {
    if (!orig.exerciseId) continue;
    const cur = currentById.get(orig.exerciseId);
    if (!cur) {
      diffs.push({
        kind: "REMOVED",
        label: orig.name,
        detail: "Removed from today's session",
      });
      continue;
    }
    const workingSets = cur.sets.filter((s) => s.setType !== "WARMUP").length;
    if (workingSets > 0 && workingSets !== orig.sets) {
      diffs.push({
        kind: "SETS_CHANGED",
        label: orig.name,
        detail: `${orig.sets} sets -> ${workingSets} sets`,
      });
    }
  }

  for (const cur of draft.exercises) {
    if (cur.exerciseId && !originalIds.has(cur.exerciseId)) {
      diffs.push({
        kind: "ADDED",
        label: cur.name,
        detail: `Added (${cur.sets.length} sets)`,
      });
    }
  }

  return diffs;
}

export function saveDraftSession(draft: ActiveWorkoutDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage quota or restricted mode
  }
}

export function loadDraftSession(): ActiveWorkoutDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveWorkoutDraft;
    if (!parsed || !Array.isArray(parsed.exercises) || !parsed.clientSessionId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDraftSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
