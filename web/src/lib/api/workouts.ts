import { apiRequest } from "./config";
import type {
  ApiResponse,
  ExerciseHistoryResponse,
  ExercisePersonalRecord,
  SaveWorkoutSessionPayload,
  UpdateWorkoutSessionPayload,
  WorkoutSessionRecord,
} from "./types";

export const fetchMyWorkoutSessions = (params?: {
  limit?: number;
  from?: string;
  to?: string;
  status?: string;
}) => {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  if (params?.status) qs.set("status", params.status);
  const query = qs.toString();
  return apiRequest<ApiResponse<WorkoutSessionRecord[]>>(
    `/portal/workout-sessions${query ? `?${query}` : ""}`,
    {},
    "Failed to fetch workout history"
  );
};

export const saveMyWorkoutSession = (payload: SaveWorkoutSessionPayload) =>
  apiRequest<
    ApiResponse<WorkoutSessionRecord> & {
      meta?: { newPrs?: ExercisePersonalRecord[]; deduplicated?: boolean };
    }
  >(
    "/portal/workout-sessions",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    "Failed to save workout session"
  );

export const updateMyWorkoutSession = (
  sessionId: string,
  payload: UpdateWorkoutSessionPayload
) =>
  apiRequest<ApiResponse<WorkoutSessionRecord>>(
    `/portal/workout-sessions/${encodeURIComponent(sessionId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    "Failed to update workout session"
  );

export const deleteMyWorkoutSession = (sessionId: string) =>
  apiRequest<ApiResponse<{ deleted: boolean; id: string }>>(
    `/portal/workout-sessions/${encodeURIComponent(sessionId)}`,
    {
      method: "DELETE",
    },
    "Failed to delete workout session"
  );

export const fetchMyWorkoutPrs = () =>
  apiRequest<ApiResponse<ExercisePersonalRecord[]>>(
    "/portal/workout-prs",
    {},
    "Failed to fetch personal records"
  );

export const fetchMyExerciseHistory = (exerciseKey: string) =>
  apiRequest<ApiResponse<ExerciseHistoryResponse>>(
    `/portal/exercises/${encodeURIComponent(exerciseKey)}/history`,
    {},
    "Failed to fetch exercise history"
  );

export const applyWorkoutToRoutine = (
  sessionId: string,
  payload: {
    dayName: string;
    exercises: Array<{
      exerciseId: string;
      sets: number;
      reps: string;
      restSeconds?: number;
      supersetGroup?: string;
      perSide?: boolean;
      notes?: string;
    }>;
  }
) =>
  apiRequest<ApiResponse<unknown>>(
    `/portal/workout-sessions/${encodeURIComponent(sessionId)}/apply-to-routine`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    "Failed to update routine from workout"
  );

export const fetchMemberWorkoutSessions = (memberId: string, limit = 20) =>
  apiRequest<ApiResponse<WorkoutSessionRecord[]>>(
    `/members/${encodeURIComponent(memberId)}/workout-sessions?limit=${limit}`,
    {},
    "Failed to fetch member workout logs"
  );

export const fetchMemberWorkoutPrs = (memberId: string) =>
  apiRequest<ApiResponse<ExercisePersonalRecord[]>>(
    `/members/${encodeURIComponent(memberId)}/workout-prs`,
    {},
    "Failed to fetch member personal records"
  );
