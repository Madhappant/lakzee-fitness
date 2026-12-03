import { apiRequest } from "./config";
import type { AnnouncementRecord, ApiResponse } from "./types";

export const fetchAnnouncements = () =>
  apiRequest<ApiResponse<AnnouncementRecord[]>>(
    "/announcements",
    {},
    "Failed to fetch announcements"
  );

export const createAnnouncement = (data: { title: string; message: string }) =>
  apiRequest<ApiResponse<AnnouncementRecord>>(
    "/announcements",
    { method: "POST", body: data },
    "Failed to create announcement"
  );

export const deleteAnnouncement = (id: string) =>
  apiRequest<ApiResponse<null>>(
    `/announcements/${id}`,
    { method: "DELETE" },
    "Failed to delete announcement"
  );

export const announcementService = {
  list: fetchAnnouncements,
  create: createAnnouncement,
  delete: deleteAnnouncement,
};
