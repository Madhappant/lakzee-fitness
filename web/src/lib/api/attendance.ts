import { apiRequest } from "./config";
import type { ApiResponse, AttendanceRecord } from "./types";

/**
 * Extracts normalized member ID or QR token from manual entry, datalist formatting
 * ("001 - Aarav One" -> "001"), JSON QR payloads, or check-in URLs.
 */
export function extractAttendanceInputId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate =
        parsed.qrCode ?? parsed.qrToken ?? parsed.lakzeeId ?? parsed.memberId ?? parsed.id;
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim();
      }
    } catch {
      // Fall through to raw string
    }
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsedUrl = new URL(trimmed);
      const token =
        parsedUrl.searchParams.get("qrCode") ||
        parsedUrl.searchParams.get("qrToken") ||
        parsedUrl.searchParams.get("code") ||
        parsedUrl.searchParams.get("lakzeeId") ||
        parsedUrl.searchParams.get("memberId") ||
        parsedUrl.searchParams.get("token");
      if (token && token.trim()) {
        return token.trim();
      }
    } catch {
      // Fall through
    }
  }

  const datalistMatch = trimmed.match(/^([A-Za-z0-9_-]{1,32})\s+-\s+.+$/);
  if (datalistMatch) {
    return datalistMatch[1].trim();
  }

  return trimmed;
}

export const fetchTodayAttendance = () => {
  const today = new Date();
  const startOfDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ).toISOString();
  const endOfDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
    23,
    59,
    59,
    999
  ).toISOString();

  return apiRequest<ApiResponse<AttendanceRecord[]>>(
    `/attendance/today?start=${encodeURIComponent(startOfDay)}&end=${encodeURIComponent(endOfDay)}`,
    {},
    "Failed to fetch attendance logs"
  );
};

export const scanAttendanceQr = (qrToken: string) =>
  apiRequest<ApiResponse<AttendanceRecord> & { message: string }>(
    "/attendance/scan",
    { method: "POST", body: { qrToken: extractAttendanceInputId(qrToken) } },
    "QR scan check-in failed"
  );

export const checkInMember = (lakzeeId: string) =>
  apiRequest<ApiResponse<AttendanceRecord> & { message: string }>(
    "/attendance/manual",
    { method: "POST", body: { lakzeeId: extractAttendanceInputId(lakzeeId) } },
    "Check-in failed"
  );

export const checkOutMember = (lakzeeId: string) =>
  apiRequest<ApiResponse<AttendanceRecord> & { message: string }>(
    "/attendance/checkout",
    { method: "POST", body: { lakzeeId: extractAttendanceInputId(lakzeeId) } },
    "Check-out failed"
  );

export const attendanceService = {
  getToday: fetchTodayAttendance,
  scanQr: scanAttendanceQr,
  checkIn: checkInMember,
  checkOut: checkOutMember,
};
