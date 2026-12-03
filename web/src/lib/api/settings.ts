import { apiRequest } from "./config";
import type { ApiResponse, SettingsRecord } from "./types";

export const fetchSettings = () =>
  apiRequest<ApiResponse<SettingsRecord>>(
    "/settings",
    { requireAuth: false, includeAuth: false },
    "Failed to fetch settings"
  );

export const updateSettings = (settingsData: Partial<SettingsRecord>) =>
  apiRequest<ApiResponse<SettingsRecord>>(
    "/settings",
    { method: "PUT", body: settingsData },
    "Failed to update settings"
  );

export const settingsService = {
  get: fetchSettings,
  update: updateSettings,
};
