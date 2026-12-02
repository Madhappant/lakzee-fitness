import { apiRequest } from "./config";
import type {
  ApiResponse,
  AssignedWorkoutDay,
  ExerciseDifficulty,
  ExerciseEquipment,
  ExerciseEra,
  ExerciseMuscleGroup,
  ExerciseRecord,
  MemberWorkoutRecord,
} from "./types";

export const EXERCISE_MUSCLE_GROUPS: readonly ExerciseMuscleGroup[] = [
  "Chest",
  "Back",
  "Legs",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Core",
  "Full Body",
];

export const EXERCISE_EQUIPMENT_TYPES: readonly ExerciseEquipment[] = [
  "Barbell",
  "Dumbbell",
  "Cable",
  "Machine",
  "Bodyweight",
  "Kettlebell",
];

export const EXERCISE_ERAS: readonly ExerciseEra[] = [
  "Classic Foundational",
  "Golden Era",
  "Modern Biomechanical",
  "Modern Functional",
];

export const EXERCISE_DIFFICULTIES: readonly ExerciseDifficulty[] = [
  "Beginner",
  "Intermediate",
  "Advanced",
];

export interface FetchExercisesFilters {
  muscleGroup?: ExerciseMuscleGroup | "";
  equipment?: ExerciseEquipment | "";
  era?: ExerciseEra | "";
  search?: string;
}

export const fetchExercises = (filters: FetchExercisesFilters = {}) => {
  const params = new URLSearchParams();
  if (filters.muscleGroup) params.set("muscleGroup", filters.muscleGroup);
  if (filters.equipment) params.set("equipment", filters.equipment);
  if (filters.era) params.set("era", filters.era);
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  const qs = params.toString();

  return apiRequest<ApiResponse<ExerciseRecord[]>>(
    `/exercises${qs ? `?${qs}` : ""}`,
    {},
    "Failed to fetch exercises"
  );
};

export interface CreateCustomExerciseInput {
  name: string;
  muscleGroup: ExerciseMuscleGroup;
  equipment: ExerciseEquipment;
  era: ExerciseEra;
  difficulty: ExerciseDifficulty;
  defaultSets: number;
  defaultReps: string;
  formCue: string;
}

export const createCustomExercise = (payload: CreateCustomExerciseInput) =>
  apiRequest<ApiResponse<ExerciseRecord>>(
    "/exercises",
    { method: "POST", body: payload },
    "Failed to create custom exercise"
  );

export const fetchMemberWorkout = (memberId: string) =>
  apiRequest<ApiResponse<MemberWorkoutRecord | null>>(
    `/members/${memberId}/workouts`,
    {},
    "Failed to fetch member workout plan"
  );

export interface SaveMemberWorkoutInput {
  planTitle: string;
  assignedDays: Array<{
    dayName: string;
    exercises: Array<{
      exerciseId: string;
      sets: number;
      reps: string;
      restSeconds?: number;
      notes?: string;
    }>;
  }>;
}

export const saveMemberWorkout = (memberId: string, payload: SaveMemberWorkoutInput) =>
  apiRequest<ApiResponse<MemberWorkoutRecord>>(
    `/members/${memberId}/workouts`,
    { method: "PUT", body: payload },
    "Failed to save member workout plan"
  );

export type { AssignedWorkoutDay };
