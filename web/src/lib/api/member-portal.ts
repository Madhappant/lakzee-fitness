import { apiRequest, getAuthToken, API_URL } from "./config";
import type {
  ApiResponse,
  WorkoutEffortMode,
  WorkoutSessionRecord,
  WorkoutWeightUnit,
  ExercisePersonalRecord,
} from "./types";

export type RoutineColorToken = "gold" | "emerald" | "sky" | "rose" | "violet" | "amber";
export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type JournalMood = "STRONG" | "NORMAL" | "TIRED" | "SORE";

export interface MemberRoutineExerciseItem {
  exerciseId?: string | null;
  exerciseName: string;
  muscleGroup?: string | null;
  equipment?: string | null;
  sets: number;
  reps: string;
  restSeconds?: number;
  perSide?: boolean;
  supersetGroup?: string | null;
  notes?: string | null;
}

export interface MemberRoutineTemplateRecord {
  id: string;
  folder: string;
  title: string;
  colorToken: RoutineColorToken;
  note?: string | null;
  assignedWeekdays: WeekdayKey[];
  rotationOrder?: number | null;
  isArchived: boolean;
  exercises: MemberRoutineExerciseItem[];
  createdAt: string;
  updatedAt: string;
}

export interface MemberTrainingPreferencesRecord {
  planMode: "WEEKLY" | "ROTATION";
  weeklyGoalDays: number;
  restDefaultSeconds: number;
  preferredUnit: WorkoutWeightUnit;
  effortMode: WorkoutEffortMode;
  goalWeightKg?: number | null;
}

export interface MemberAwardRecord {
  id: string;
  title: string;
  description: string;
  tier: "BRONZE" | "SILVER" | "GOLD";
  earned: boolean;
  progress: number;
  target: number;
}

export interface MemberPortalSummaryResponse {
  todayKey: string;
  todayDayKey: WeekdayKey;
  streakDays: number;
  level: number;
  xp: number;
  levelProgressPct: number;
  thisWeek: {
    volumeKg: number;
    volumeTonnes: number;
    sets: number;
    prs: number;
    daysTrained: number;
    weeklyGoalDays: number;
    trainedToday: boolean;
    strip: Array<{
      label: string;
      dayKey: WeekdayKey;
      dateKey: string;
      trained: boolean;
      hasWorkout: boolean;
      isToday: boolean;
      isFuture: boolean;
    }>;
  };
  totals: {
    sessions: number;
    sets: number;
    hours: number;
    tonnes: number;
    volumeKg: number;
    prCount: number;
  };
  volume30d: {
    volumeKg: number;
    tonnes: number;
    deltaPct: number;
    sparkline: Array<{ bucket: number; volumeKg: number }>;
  };
  weightTrend: {
    latestWeightKg: number | null;
    latestDate: string | null;
    goalWeightKg: number | null;
    series: Array<{ date: string; weightKg: number }>;
  };
  heatmap: Array<{ date: string; active: boolean; volumeKg: number; level: number }>;
  muscles: {
    volume30d: Record<string, number>;
    recovery: Record<string, { hoursSince: number; state: "fatigued" | "recovering" | "ready" }>;
    untrained: string[];
  };
  awards: MemberAwardRecord[];
  preferences: MemberTrainingPreferencesRecord;
  todayRoutine: MemberRoutineTemplateRecord | null;
  routines: MemberRoutineTemplateRecord[];
  assignedWorkoutTitle: string | null;
  recentSessions: WorkoutSessionRecord[];
  prs: ExercisePersonalRecord[];
}

export interface MemberJournalNoteRecord {
  id: string;
  title: string;
  body: string;
  mood?: JournalMood | null;
  entryDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface SelfBodyProgressRecord {
  id: string;
  recordedAt: string;
  weightKg: number;
  bodyFatPercent?: number | null;
  chestCm?: number | null;
  armCm?: number | null;
  waistCm?: number | null;
  notes?: string | null;
}

export const fetchMyPortalSummary = () =>
  apiRequest<ApiResponse<MemberPortalSummaryResponse>>(
    "/portal/summary",
    {},
    "Failed to load member dashboard summary"
  );

export const fetchMyRoutines = (includeArchived = false) =>
  apiRequest<ApiResponse<MemberRoutineTemplateRecord[]>>(
    `/portal/routines${includeArchived ? "?includeArchived=true" : ""}`,
    {},
    "Failed to fetch routines"
  );

export const createMyRoutine = (payload: {
  folder?: string;
  title: string;
  colorToken?: RoutineColorToken;
  note?: string;
  assignedWeekdays?: WeekdayKey[];
  rotationOrder?: number;
  exercises: MemberRoutineExerciseItem[];
}) =>
  apiRequest<ApiResponse<MemberRoutineTemplateRecord>>(
    "/portal/routines",
    { method: "POST", body: JSON.stringify(payload) },
    "Failed to create routine"
  );

export const updateMyRoutine = (
  id: string,
  payload: Partial<{
    folder: string;
    title: string;
    colorToken: RoutineColorToken;
    note: string;
    assignedWeekdays: WeekdayKey[];
    rotationOrder: number;
    isArchived: boolean;
    exercises: MemberRoutineExerciseItem[];
  }>
) =>
  apiRequest<ApiResponse<MemberRoutineTemplateRecord>>(
    `/portal/routines/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    "Failed to update routine"
  );

export const deleteMyRoutine = (id: string) =>
  apiRequest<ApiResponse<{ deleted: boolean; id: string }>>(
    `/portal/routines/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "Failed to delete routine"
  );

export const fetchMyPreferences = () =>
  apiRequest<ApiResponse<MemberTrainingPreferencesRecord>>(
    "/portal/preferences",
    {},
    "Failed to load preferences"
  );

export const updateMyPreferences = (
  payload: Partial<MemberTrainingPreferencesRecord>
) =>
  apiRequest<ApiResponse<MemberTrainingPreferencesRecord>>(
    "/portal/preferences",
    { method: "PATCH", body: JSON.stringify(payload) },
    "Failed to save preferences"
  );

export const fetchMyBodyProgress = () =>
  apiRequest<ApiResponse<{ heightCm: number | null; entries: SelfBodyProgressRecord[] }>>(
    "/portal/progress",
    {},
    "Failed to load body progress"
  );

export const logMyBodyProgress = (payload: {
  recordedAt?: string;
  weightKg: number;
  bodyFatPercent?: number;
  chestCm?: number;
  armCm?: number;
  waistCm?: number;
  notes?: string;
}) =>
  apiRequest<ApiResponse<SelfBodyProgressRecord>>(
    "/portal/progress",
    { method: "POST", body: JSON.stringify(payload) },
    "Failed to log measurement"
  );

export const deleteMyBodyProgress = (entryId: string) =>
  apiRequest<ApiResponse<{ deleted: boolean; id: string }>>(
    `/portal/progress/${encodeURIComponent(entryId)}`,
    { method: "DELETE" },
    "Failed to delete measurement"
  );

export const fetchMyJournal = (search?: string) =>
  apiRequest<ApiResponse<MemberJournalNoteRecord[]>>(
    `/portal/journal${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    {},
    "Failed to load journal notes"
  );

export const createMyJournalNote = (payload: {
  title: string;
  body: string;
  mood?: JournalMood;
  entryDate?: string;
}) =>
  apiRequest<ApiResponse<MemberJournalNoteRecord>>(
    "/portal/journal",
    { method: "POST", body: JSON.stringify(payload) },
    "Failed to save journal note"
  );

export const updateMyJournalNote = (
  id: string,
  payload: Partial<{ title: string; body: string; mood: JournalMood; entryDate: string }>
) =>
  apiRequest<ApiResponse<MemberJournalNoteRecord>>(
    `/portal/journal/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    "Failed to update journal note"
  );

export const deleteMyJournalNote = (id: string) =>
  apiRequest<ApiResponse<{ deleted: boolean; id: string }>>(
    `/portal/journal/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    "Failed to delete journal note"
  );

export async function downloadMyTrainingBackup(): Promise<string> {
  const token = getAuthToken();
  const res = await fetch(`${API_URL}/portal/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: "include",
  });
  if (!res.ok) throw new Error("Failed to export training backup");
  return res.text();
}
