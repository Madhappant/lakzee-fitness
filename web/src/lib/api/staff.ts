import { apiRequest } from "./config";
import type { ApiResponse, UserSummary } from "./types";

export const fetchStaff = () =>
  apiRequest<ApiResponse<UserSummary[]>>("/staff", {}, "Failed to fetch staff");

export const assignRole = (userId: string, role: string) =>
  apiRequest<ApiResponse<UserSummary>>(
    "/staff/assign",
    { method: "POST", body: { userId, role } },
    "Failed to assign role"
  );

export const revokeRole = (userId: string) =>
  apiRequest<ApiResponse<UserSummary>>(
    `/staff/${userId}/revoke`,
    { method: "POST" },
    "Failed to revoke role"
  );

export const staffService = {
  list: fetchStaff,
  assignRole,
  revokeRole,
};
