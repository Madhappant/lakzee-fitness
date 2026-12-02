import { apiRequest } from "./config";
import type {
  ApiResponse,
  BodyProgressEntry,
  LogBodyProgressPayload,
  MemberProgressResponse,
} from "./types";

export const fetchMemberProgress = (memberId: string) =>
  apiRequest<ApiResponse<MemberProgressResponse>>(
    `/members/${memberId}/progress`,
    {},
    "Failed to fetch body progress metrics"
  );

export const logMemberProgress = (memberId: string, payload: LogBodyProgressPayload) =>
  apiRequest<ApiResponse<BodyProgressEntry>>(
    `/members/${memberId}/progress`,
    { method: "POST", body: payload },
    "Failed to save body measurement"
  );

export const deleteMemberProgressEntry = (memberId: string, entryId: string) =>
  apiRequest<ApiResponse<void>>(
    `/members/${memberId}/progress/${entryId}`,
    { method: "DELETE" },
    "Failed to delete measurement entry"
  );
