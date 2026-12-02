/* eslint-disable @typescript-eslint/no-explicit-any */
import { PrismaClient } from '@prisma/client';
import { AttendanceRepository, attendanceRepository } from '../repositories/attendance.repository';
import { CACHE_KEYS, invalidateTenantCacheScopes, memoryCache } from '../utils/cache';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import {
  assertBranchOwnership,
  buildBranchWhere,
  PRIMARY_BRANCH_ID,
  scopedCacheKey,
  type TenantScope,
} from '../utils/tenant';

const SESSION_WINDOW_HOURS = 16;
const AUTO_CHECKOUT_DURATION_MS = 2 * 60 * 60 * 1000;
const ATTENDANCE_TODAY_CACHE_TTL_SECONDS = 30;
const DEFAULT_STUDIO_UTC_OFFSET_MINUTES = Number(
  process.env.STUDIO_TZ_OFFSET_MINUTES ?? 330 // Asia/Kolkata (IST = UTC+05:30)
);

export type OpenSessionDecision =
  | { action: 'ALLOW' }
  | { action: 'REJECT_ALREADY_CHECKED_IN' }
  | { action: 'AUTO_CLOSE'; attendanceId: string; autoCheckOutAt: Date };

/**
 * Computes exact [startOfDay, endOfDay] UTC Date boundaries for the gym studio timezone
 * (defaulting to IST UTC+05:30) so Render UTC hosts never misclassify early-morning check-ins.
 */
export function getStudioDayBounds(
  referenceNow: Date = new Date(),
  utcOffsetMinutes: number = DEFAULT_STUDIO_UTC_OFFSET_MINUTES
): { startOfDay: Date; endOfDay: Date } {
  const offsetMs = Math.trunc(utcOffsetMinutes) * 60 * 1000;
  const shifted = new Date(referenceNow.getTime() + offsetMs);
  const startUtcMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    0,
    0,
    0,
    0
  );
  const startOfDay = new Date(startUtcMs - offsetMs);
  const endOfDay = new Date(startOfDay.getTime() + 86_400_000 - 1);
  return { startOfDay, endOfDay };
}

/**
 * Extracts clean member ID or QR token from manual input, UI datalist strings ("001 - Aarav One"),
 * JSON QR payloads, or URL query strings (?qrCode=... / ?token=... / ?memberId=...).
 */
export function normalizeAttendanceIdentifier(rawInput: unknown): string {
  if (typeof rawInput !== 'string') return '';
  // Strip control characters and trim outer whitespace
  const trimmed = rawInput.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!trimmed) return '';

  // Support JSON QR payloads
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate =
        parsed.qrCode ?? parsed.qrToken ?? parsed.lakzeeId ?? parsed.memberId ?? parsed.id;
      if (typeof candidate === 'string' && candidate.trim()) {
        return normalizeAttendanceIdentifier(candidate);
      }
    } catch {
      // Treat malformed JSON-like input as raw string lookup
    }
  }

  // Support URL QR codes containing token/code/memberId query parameters
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsedUrl = new URL(trimmed);
      const paramValue =
        parsedUrl.searchParams.get('qrCode') ||
        parsedUrl.searchParams.get('qrToken') ||
        parsedUrl.searchParams.get('code') ||
        parsedUrl.searchParams.get('lakzeeId') ||
        parsedUrl.searchParams.get('memberId') ||
        parsedUrl.searchParams.get('token');
      if (paramValue && paramValue.trim()) {
        return paramValue.trim();
      }
    } catch {
      // Ignore malformed URLs and fall back
    }
  }

  // Extract ID prefix from datalist formatted options like "001 - Aarav One" or "LZ-104 - John"
  const datalistMatch = trimmed.match(/^([A-Za-z0-9_-]{1,32})\s+-\s+.+$/);
  if (datalistMatch) {
    return datalistMatch[1].trim();
  }

  return trimmed;
}

export function evaluateCheckInWindow(
  now: Date,
  openCheckIn: { id: string; checkIn: Date } | null
): OpenSessionDecision {
  if (!openCheckIn) {
    return { action: 'ALLOW' };
  }

  const checkInDate = new Date(openCheckIn.checkIn);
  const diffHours = (now.getTime() - checkInDate.getTime()) / (1000 * 60 * 60);

  if (diffHours < SESSION_WINDOW_HOURS) {
    return { action: 'REJECT_ALREADY_CHECKED_IN' };
  }

  return {
    action: 'AUTO_CLOSE',
    attendanceId: openCheckIn.id,
    autoCheckOutAt: new Date(checkInDate.getTime() + AUTO_CHECKOUT_DURATION_MS),
  };
}

export class AttendanceService {
  constructor(private readonly repo: AttendanceRepository = attendanceRepository) {}

  async findMemberByIdentifier(sanitizedId: string, branchId?: string | null) {
    const exactMatches = await this.repo.findMembersByExactIdentifier(sanitizedId, branchId);
    if (exactMatches.length > 0) {
      return exactMatches;
    }
    if (sanitizedId.length < 2) {
      return [];
    }
    return this.repo.findMembersByNameFragment(sanitizedId, branchId);
  }

  private async resolveUniqueMember(rawIdentifier: unknown, tenant?: TenantScope) {
    const sanitized = normalizeAttendanceIdentifier(rawIdentifier);
    if (!sanitized) {
      throw new BadRequestError('Member ID or QR code is required');
    }

    const members = await this.findMemberByIdentifier(sanitized, tenant?.branchId);
    if (members.length === 0) {
      // Detect explicit cross-branch QR scan attempts cleanly with HTTP 403
      if (tenant?.branchId && typeof (this.repo as any).findMemberByQrCodeUnscoped === 'function') {
        const crossBranchMatch = await this.repo.findMemberByQrCodeUnscoped(sanitized);
        if (crossBranchMatch) {
          assertBranchOwnership(crossBranchMatch.branchId, tenant);
        }
      }
      throw new NotFoundError('Member not found');
    }
    if (members.length > 1) {
      throw new BadRequestError('Multiple members found. Please use exact ID or scan QR.');
    }
    assertBranchOwnership(members[0].branchId, tenant);
    return members[0];
  }

  private hydrateAttendanceMember(attendance: any, member: any, effectiveBranchId: string) {
    if (attendance?.member) {
      return attendance;
    }
    return {
      ...attendance,
      branchId: attendance?.branchId ?? effectiveBranchId,
      member: {
        id: member.id,
        branchId: member.branchId ?? effectiveBranchId,
        memberId: member.memberId,
        user: member.user,
      },
    };
  }

  async checkIn(rawIdentifier: unknown, now = new Date(), tenant?: TenantScope) {
    const member = await this.resolveUniqueMember(rawIdentifier, tenant);
    const { startOfDay } = getStudioDayBounds(now);

    const [activeSub, existingCheckIn] = await this.repo.findCheckInPreconditions(
      member.id,
      startOfDay
    );
    if (!activeSub) {
      throw new ForbiddenError('Member does not have an active non-expired subscription');
    }

    const decision = evaluateCheckInWindow(now, existingCheckIn);
    if (decision.action === 'REJECT_ALREADY_CHECKED_IN') {
      throw new BadRequestError('Member is already checked in and has not checked out');
    }

    const autoCloseSession =
      decision.action === 'AUTO_CLOSE'
        ? { attendanceId: decision.attendanceId, autoCheckOutAt: decision.autoCheckOutAt }
        : undefined;

    const effectiveBranchId = member.branchId ?? tenant?.branchId ?? PRIMARY_BRANCH_ID;
    const attendance = await this.repo.recordCheckInTransaction(
      member.id,
      now,
      autoCloseSession,
      effectiveBranchId
    );
    invalidateTenantCacheScopes(effectiveBranchId, 'attendance', 'dashboard', 'reports');

    return {
      memberName: `${member.user.firstName} ${member.user.lastName}`,
      attendance: this.hydrateAttendanceMember(attendance, member, effectiveBranchId),
    };
  }

  async checkOut(rawIdentifier: unknown, now = new Date(), tenant?: TenantScope) {
    const member = await this.resolveUniqueMember(rawIdentifier, tenant);
    const existingCheckIn = await this.repo.findLatestOpenSessionId(member.id);

    if (!existingCheckIn) {
      throw new BadRequestError('Member is not checked in or already checked out');
    }

    const attendance = await this.repo.completeCheckOut(existingCheckIn.id, now);
    const effectiveBranchId = member.branchId ?? tenant?.branchId ?? PRIMARY_BRANCH_ID;
    invalidateTenantCacheScopes(effectiveBranchId, 'attendance', 'dashboard', 'reports');

    return {
      memberName: `${member.user.firstName} ${member.user.lastName}`,
      attendance: this.hydrateAttendanceMember(attendance, member, effectiveBranchId),
    };
  }

  async listTodayAttendance(
    startParam?: unknown,
    endParam?: unknown,
    branchId?: string | null
  ) {
    const defaultBounds = getStudioDayBounds(new Date());
    let startDate = defaultBounds.startOfDay;
    let endDate: Date | undefined = endParam ? undefined : defaultBounds.endOfDay;

    if (startParam) {
      const parsedStart = new Date(String(startParam));
      if (isNaN(parsedStart.getTime())) {
        throw new BadRequestError('Invalid start date');
      }
      startDate = parsedStart;
    }

    if (endParam) {
      const parsedEnd = new Date(String(endParam));
      if (isNaN(parsedEnd.getTime())) {
        throw new BadRequestError('Invalid end date');
      }
      endDate = parsedEnd;
    }

    const cacheKey = `${scopedCacheKey(CACHE_KEYS.ATTENDANCE_TODAY, branchId)}:${startDate.toISOString()}:${endDate ? endDate.toISOString() : 'open'}`;
    const cached = await memoryCache.getDistributed<any[]>(
      cacheKey,
      ATTENDANCE_TODAY_CACHE_TTL_SECONDS
    );
    if (cached) {
      return {
        logs: cached,
        cached: true,
        dayStart: startDate.toISOString(),
        dayEnd: endDate?.toISOString() ?? null,
      };
    }

    const whereClause: Record<string, any> = {
      checkIn: {
        gte: startDate,
        ...(endDate ? { lte: endDate } : {}),
      },
      ...buildBranchWhere(branchId),
    };

    const logs = await this.repo.listAttendanceLogs(whereClause);
    memoryCache.set(cacheKey, logs, ATTENDANCE_TODAY_CACHE_TTL_SECONDS);

    return {
      logs,
      cached: false,
      dayStart: startDate.toISOString(),
      dayEnd: endDate?.toISOString() ?? null,
    };
  }

  async listAttendance(startParam?: unknown, endParam?: unknown, branchId?: string | null) {
    const { logs } = await this.listTodayAttendance(startParam, endParam, branchId);
    return logs;
  }
}

export const attendanceService = new AttendanceService();

export function findMemberByIdentifier(db: PrismaClient, sanitizedId: string) {
  return new AttendanceService(new AttendanceRepository(db)).findMemberByIdentifier(sanitizedId);
}

export function performMemberCheckIn(db: PrismaClient, rawIdentifier: unknown, now = new Date()) {
  return new AttendanceService(new AttendanceRepository(db)).checkIn(rawIdentifier, now);
}

export function performMemberCheckOut(db: PrismaClient, rawIdentifier: unknown, now = new Date()) {
  return new AttendanceService(new AttendanceRepository(db)).checkOut(rawIdentifier, now);
}
