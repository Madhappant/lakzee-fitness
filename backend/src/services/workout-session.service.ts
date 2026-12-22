import {
  CACHE_KEYS,
  invalidateTenantCacheScopes,
  memoryCache,
} from '../utils/cache';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors';
import {
  assertBranchOwnership,
  PRIMARY_BRANCH_ID,
  scopedCacheKey,
  type TenantScope,
} from '../utils/tenant';
import {
  computeSessionTotals,
  estimate1RM,
  normalizeExerciseKey,
  recomputePersonalRecordsAndFlags,
  round1,
  type WorkoutSetInput,
  type WorkoutWeightUnit,
} from '../utils/workout-metrics';
import {
  type PersistWorkoutSetData,
  WorkoutSessionRepository,
  workoutSessionRepository,
} from '../repositories/workout-session.repository';

function normalizeSetRows(sets: WorkoutSetInput[]): PersistWorkoutSetData[] {
  return sets.map((s, idx) => {
    const unit: WorkoutWeightUnit = s.unit === 'lb' ? 'lb' : 'kg';
    const completed = Boolean(s.completed);
    const weightVal =
      s.weightKg !== undefined && s.weightKg !== null && Number.isFinite(Number(s.weightKg))
        ? Number(s.weightKg)
        : null;
    return {
      exerciseId: s.exerciseId || null,
      exerciseKey: s.exerciseKey || normalizeExerciseKey(s.exerciseName),
      exerciseName: s.exerciseName.trim(),
      muscleGroup: s.muscleGroup || null,
      supersetGroup: s.supersetGroup || null,
      orderIndex: Number.isFinite(s.orderIndex) ? Number(s.orderIndex) : idx,
      setNumber: Math.max(1, Number(s.setNumber || 1)),
      setType: s.setType || 'WORKING',
      weightKg: weightVal,
      unit,
      reps: s.reps !== undefined && s.reps !== null ? Number(s.reps) : null,
      repsPerSide: Boolean(s.repsPerSide),
      durationSeconds:
        s.durationSeconds !== undefined && s.durationSeconds !== null
          ? Number(s.durationSeconds)
          : null,
      distanceMeters:
        s.distanceMeters !== undefined && s.distanceMeters !== null
          ? Number(s.distanceMeters)
          : null,
      speedKph: s.speedKph !== undefined && s.speedKph !== null ? Number(s.speedKph) : null,
      inclinePct:
        s.inclinePct !== undefined && s.inclinePct !== null ? Number(s.inclinePct) : null,
      rpe: s.rpe !== undefined && s.rpe !== null ? Number(s.rpe) : null,
      rir: s.rir !== undefined && s.rir !== null ? Number(s.rir) : null,
      completed,
      completedAt: completed
        ? s.completedAt
          ? new Date(s.completedAt)
          : new Date()
        : null,
      isPr: false,
      notes: s.notes?.trim() || null,
    };
  });
}

export class WorkoutSessionService {
  constructor(private readonly repo: WorkoutSessionRepository = workoutSessionRepository) {}

  private async resolveMyProfile(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const profile = await this.repo.findMemberProfileByAnyId(userId);
    if (!profile) throw new NotFoundError('Member profile not found');
    return profile;
  }

  private async resolveAccessibleMember(
    targetId: string,
    requester?: { id: string; role: string },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) throw new NotFoundError('Member profile not found');
    if (requester?.role === 'MEMBER' && profile.userId !== requester.id) {
      throw new ForbiddenError('Forbidden: You can only view your own workouts');
    }
    assertBranchOwnership(profile.branchId, tenant);
    return profile;
  }

  private async recomputeAndPersistPrs(memberId: string, branchId: string | null) {
    const completedSessions = await this.repo.findCompletedSessionsForMember(memberId);
    const previousStates = completedSessions.flatMap((sess) =>
      sess.sets.map((s) => ({ id: s.id, isPr: Boolean(s.isPr) }))
    );
    const { records, prSetIds } = recomputePersonalRecordsAndFlags(
      completedSessions.map((s) => ({
        id: s.id,
        status: s.status,
        startedAt: s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt),
        sets: s.sets,
      }))
    );
    await this.repo.syncPersonalRecordsAndFlags(
      memberId,
      branchId,
      records,
      prSetIds,
      previousStates
    );
    return { records, prSetIds };
  }

  async listMySessions(
    userId: string | undefined,
    query: { limit?: number; from?: string; to?: string; status?: string } = {}
  ) {
    const profile = await this.resolveMyProfile(userId);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 30)));
    const canCache = !query.from && !query.to && !query.status && this.repo === workoutSessionRepository;
    const branchId = profile.branchId || PRIMARY_BRANCH_ID;
    const cacheKey = `${scopedCacheKey(CACHE_KEYS.WORKOUT_SESSIONS_PREFIX, branchId)}:${profile.id}:${limit}`;

    if (canCache) {
      const cached = await memoryCache.getDistributed<any[]>(cacheKey, 60);
      if (cached) return cached;
    }

    const sessions = await this.repo.findSessionsByMember(profile.id, {
      limit,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      status: query.status,
    });

    if (canCache) {
      memoryCache.set(cacheKey, sessions, 60);
    }
    return sessions;
  }

  async listMemberSessions(
    targetId: string,
    query: { limit?: number; from?: string; to?: string; status?: string } = {},
    requester?: { id: string; role: string },
    tenant?: TenantScope
  ) {
    const profile = await this.resolveAccessibleMember(targetId, requester, tenant);
    return this.repo.findSessionsByMember(profile.id, {
      limit: Math.min(100, Math.max(1, Number(query.limit ?? 30))),
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      status: query.status,
    });
  }

  async getMySessionById(userId: string | undefined, sessionId: string) {
    const profile = await this.resolveMyProfile(userId);
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.memberId !== profile.id) {
      throw new NotFoundError('Workout session not found');
    }
    return session;
  }

  async saveMySession(userId: string | undefined, input: any) {
    const profile = await this.resolveMyProfile(userId);
    const branchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    const clientSessionId = input.clientSessionId ? String(input.clientSessionId).trim() : null;

    if (clientSessionId) {
      const existing = await this.repo.findByClientSessionId(profile.id, clientSessionId);
      if (existing) {
        return { session: existing, newPrs: [], deduplicated: true };
      }
    }

    const beforeRecords = await this.repo.findPersonalRecordsByMember(profile.id);
    const beforeMap = new Map(
      beforeRecords.map((r) => [`${r.exerciseKey}::${r.recordType}`, Number(r.value)])
    );

    const normalizedSets = normalizeSetRows(Array.isArray(input.sets) ? input.sets : []);
    const totals = computeSessionTotals(normalizedSets);
    const startedAt = input.startedAt ? new Date(input.startedAt) : new Date();
    const endedAt =
      input.status === 'IN_PROGRESS'
        ? null
        : input.endedAt
          ? new Date(input.endedAt)
          : new Date();
    const computedDuration =
      Number.isFinite(Number(input.durationSeconds)) && Number(input.durationSeconds) > 0
        ? Math.round(Number(input.durationSeconds))
        : endedAt
          ? Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000))
          : 0;

    const created = await this.repo.saveNewSession(
      {
        clientSessionId,
        branchId,
        memberId: profile.id,
        sourceRoutineId: input.sourceRoutineId || null,
        routineDayName: input.routineDayName || null,
        title: String(input.title || 'Workout Session').trim(),
        startedAt,
        endedAt,
        durationSeconds: computedDuration,
        totalVolumeKg: totals.totalVolumeKg,
        totalSets: totals.totalSets,
        completedSets: totals.completedSets,
        notes: input.notes?.trim() || null,
        bodyWeightKg:
          input.bodyWeightKg !== undefined && input.bodyWeightKg !== null
            ? Number(input.bodyWeightKg)
            : null,
        effortMode: input.effortMode === 'RPE' ? 'RPE' : 'RIR',
        isBackfill: Boolean(input.isBackfill),
        status: input.status || 'COMPLETED',
      },
      normalizedSets
    );

    let newPrs: any[] = [];
    if (created.status === 'COMPLETED') {
      const { records } = await this.recomputeAndPersistPrs(profile.id, branchId);
      newPrs = records.filter((rec) => {
        if (rec.sessionId !== created.id) return false;
        const prev = beforeMap.get(`${rec.exerciseKey}::${rec.recordType}`);
        return prev === undefined || rec.value > prev;
      });
    }

    invalidateTenantCacheScopes(branchId, 'workouts');
    const hydrated = await this.repo.findSessionById(created.id);
    return { session: hydrated ?? created, newPrs, deduplicated: false };
  }

  async updateMySession(userId: string | undefined, sessionId: string, input: any) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findSessionById(sessionId);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Workout session not found');
    }

    const patch: Record<string, any> = {};
    if (input.title !== undefined) patch.title = String(input.title).trim();
    if (input.startedAt !== undefined) patch.startedAt = new Date(input.startedAt);
    if (input.endedAt !== undefined) patch.endedAt = new Date(input.endedAt);
    if (input.durationSeconds !== undefined) {
      patch.durationSeconds = Math.max(0, Math.round(Number(input.durationSeconds)));
    }
    if (input.notes !== undefined) patch.notes = String(input.notes || '').trim() || null;
    if (input.bodyWeightKg !== undefined) {
      patch.bodyWeightKg =
        input.bodyWeightKg === null ? null : Number(input.bodyWeightKg);
    }
    if (input.effortMode !== undefined) {
      patch.effortMode = input.effortMode === 'RPE' ? 'RPE' : 'RIR';
    }
    if (input.status !== undefined) patch.status = input.status;

    let normalizedSets: PersistWorkoutSetData[] | undefined;
    if (Array.isArray(input.sets)) {
      normalizedSets = normalizeSetRows(input.sets);
      const totals = computeSessionTotals(normalizedSets);
      patch.totalVolumeKg = totals.totalVolumeKg;
      patch.totalSets = totals.totalSets;
      patch.completedSets = totals.completedSets;
    }

    await this.repo.updateSessionWithOptionalSets(existing.id, patch, normalizedSets);
    await this.recomputeAndPersistPrs(profile.id, profile.branchId ?? PRIMARY_BRANCH_ID);
    invalidateTenantCacheScopes(profile.branchId ?? PRIMARY_BRANCH_ID, 'workouts');
    return this.repo.findSessionById(existing.id);
  }

  async deleteMySession(userId: string | undefined, sessionId: string) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findSessionById(sessionId);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Workout session not found');
    }

    await this.repo.deleteSessionById(existing.id);
    await this.recomputeAndPersistPrs(profile.id, profile.branchId ?? PRIMARY_BRANCH_ID);
    invalidateTenantCacheScopes(profile.branchId ?? PRIMARY_BRANCH_ID, 'workouts');
    return { deleted: true, id: existing.id };
  }

  async getMyPersonalRecords(userId?: string) {
    const profile = await this.resolveMyProfile(userId);
    const branchId = profile.branchId || PRIMARY_BRANCH_ID;
    const cacheKey = `${scopedCacheKey(CACHE_KEYS.WORKOUT_PRS_PREFIX, branchId)}:${profile.id}`;
    if (this.repo === workoutSessionRepository) {
      const cached = await memoryCache.getDistributed<any[]>(cacheKey, 60);
      if (cached) return cached;
    }
    const records = await this.repo.findPersonalRecordsByMember(profile.id);
    if (this.repo === workoutSessionRepository) {
      memoryCache.set(cacheKey, records, 60);
    }
    return records;
  }

  async getMemberPersonalRecords(
    targetId: string,
    requester?: { id: string; role: string },
    tenant?: TenantScope
  ) {
    const profile = await this.resolveAccessibleMember(targetId, requester, tenant);
    return this.repo.findPersonalRecordsByMember(profile.id);
  }

  async getMyExerciseHistory(userId: string | undefined, rawKey: string) {
    const profile = await this.resolveMyProfile(userId);
    const exerciseKey = normalizeExerciseKey(rawKey);
    const historySessions = await this.repo.findExerciseHistory(profile.id, exerciseKey, 15);
    const latestCompleted = historySessions[0];
    const lastSets = latestCompleted
      ? latestCompleted.sets.filter((s: any) => s.completed)
      : [];

    const trend = historySessions
      .slice()
      .reverse()
      .map((sess: any) => {
        let best1RM = 0;
        let topWeight = 0;
        let volume = 0;
        for (const s of sess.sets) {
          if (!s.completed || s.setType === 'WARMUP') continue;
          const w = Number(s.weightKg ?? 0);
          const r = Number(s.reps ?? 0);
          if (w > topWeight) topWeight = w;
          if (w > 0 && r > 0) {
            const est = estimate1RM(w, r).avg;
            if (est > best1RM) best1RM = est;
            volume += w * (s.repsPerSide ? r * 2 : r);
          }
        }
        return {
          sessionId: sess.id,
          date: sess.startedAt,
          best1RM: round1(best1RM),
          topWeight: round1(topWeight),
          volume: round1(volume),
        };
      });

    return {
      exerciseKey,
      lastSessionDate: latestCompleted?.startedAt ?? null,
      lastSets,
      sessions: historySessions,
      trend,
    };
  }

  async applyRoutinePatchFromSession(
    userId: string | undefined,
    sessionId: string,
    input: {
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
  ) {
    const profile = await this.resolveMyProfile(userId);
    const session = await this.repo.findSessionById(sessionId);
    if (!session || session.memberId !== profile.id) {
      throw new NotFoundError('Workout session not found');
    }
    const existingRoutine = await this.repo.findMemberWorkoutByMemberId(profile.id);
    if (!existingRoutine) {
      throw new NotFoundError('No assigned structured routine found to update');
    }

    const currentDays = Array.isArray(existingRoutine.assignedDays)
      ? ([...existingRoutine.assignedDays] as any[])
      : [];
    const targetLower = input.dayName.trim().toLowerCase();
    const matchIndex = currentDays.findIndex(
      (d) => String(d?.dayName || '').trim().toLowerCase() === targetLower
    );

    const updatedDay = {
      ...(matchIndex >= 0 ? currentDays[matchIndex] : {}),
      dayName: matchIndex >= 0 ? currentDays[matchIndex].dayName : input.dayName.trim(),
      exercises: input.exercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        sets: ex.sets,
        reps: ex.reps,
        ...(ex.restSeconds !== undefined ? { restSeconds: ex.restSeconds } : {}),
        ...(ex.supersetGroup ? { supersetGroup: ex.supersetGroup } : {}),
        ...(ex.perSide !== undefined ? { perSide: ex.perSide } : {}),
        ...(ex.notes ? { notes: ex.notes } : {}),
      })),
    };

    if (matchIndex >= 0) {
      currentDays[matchIndex] = updatedDay;
    } else {
      currentDays.push(updatedDay);
    }

    const saved = await this.repo.updateMemberWorkoutDays(profile.id, currentDays, profile.userId);
    invalidateTenantCacheScopes(profile.branchId ?? PRIMARY_BRANCH_ID, 'workouts', 'members');
    return saved;
  }
}

export const workoutSessionService = new WorkoutSessionService();
