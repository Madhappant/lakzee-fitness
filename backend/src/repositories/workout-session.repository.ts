import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import type { PersonalRecordCandidate } from '../utils/workout-metrics';

const SESSION_LIST_SELECT = {
  id: true,
  clientSessionId: true,
  branchId: true,
  memberId: true,
  sourceRoutineId: true,
  routineDayName: true,
  title: true,
  startedAt: true,
  endedAt: true,
  durationSeconds: true,
  totalVolumeKg: true,
  totalSets: true,
  completedSets: true,
  notes: true,
  bodyWeightKg: true,
  effortMode: true,
  isBackfill: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  sets: {
    orderBy: [{ orderIndex: 'asc' as const }, { setNumber: 'asc' as const }],
  },
} satisfies Prisma.WorkoutSessionSelect;

export interface PersistWorkoutSetData {
  exerciseId: string | null;
  exerciseKey: string;
  exerciseName: string;
  muscleGroup: string | null;
  supersetGroup: string | null;
  orderIndex: number;
  setNumber: number;
  setType: string;
  weightKg: number | null;
  unit: string;
  reps: number | null;
  repsPerSide: boolean;
  durationSeconds: number | null;
  distanceMeters: number | null;
  speedKph: number | null;
  inclinePct: number | null;
  rpe: number | null;
  rir: number | null;
  completed: boolean;
  completedAt: Date | null;
  isPr: boolean;
  notes: string | null;
}

export class WorkoutSessionRepository {
  constructor(private readonly db = prisma) {}

  findMemberProfileByAnyId(targetId: string) {
    return this.db.memberProfile.findFirst({
      where: {
        OR: [{ id: targetId }, { userId: targetId }],
      },
      select: { id: true, userId: true, branchId: true, memberId: true },
    });
  }

  findSessionsByMember(
    memberId: string,
    opts: { limit?: number; from?: Date; to?: Date; status?: string } = {}
  ) {
    const where: Record<string, any> = { memberId };
    if (opts.status) {
      where.status = opts.status;
    }
    if (opts.from || opts.to) {
      where.startedAt = {
        ...(opts.from ? { gte: opts.from } : {}),
        ...(opts.to ? { lte: opts.to } : {}),
      };
    }
    return this.db.workoutSession.findMany({
      where,
      select: SESSION_LIST_SELECT,
      orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(100, Math.max(1, opts.limit ?? 30)),
    });
  }

  findSessionById(id: string) {
    return this.db.workoutSession.findUnique({
      where: { id },
      select: SESSION_LIST_SELECT,
    });
  }

  findByClientSessionId(memberId: string, clientSessionId: string) {
    return this.db.workoutSession.findUnique({
      where: {
        memberId_clientSessionId: { memberId, clientSessionId },
      },
      select: SESSION_LIST_SELECT,
    });
  }

  findCompletedSessionsForMember(memberId: string) {
    return this.db.workoutSession.findMany({
      where: { memberId, status: 'COMPLETED' },
      select: {
        id: true,
        status: true,
        startedAt: true,
        sets: {
          orderBy: [{ orderIndex: 'asc' }, { setNumber: 'asc' }],
          select: {
            id: true,
            exerciseId: true,
            exerciseKey: true,
            exerciseName: true,
            setType: true,
            weightKg: true,
            reps: true,
            repsPerSide: true,
            durationSeconds: true,
            completed: true,
            isPr: true,
          },
        },
      },
      orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    });
  }

  findPersonalRecordsByMember(memberId: string) {
    return this.db.exercisePersonalRecord.findMany({
      where: { memberId },
      orderBy: [{ achievedAt: 'desc' }, { exerciseName: 'asc' }],
    });
  }

  findExerciseHistory(memberId: string, exerciseKey: string, limit = 15) {
    return this.db.workoutSession.findMany({
      where: {
        memberId,
        status: 'COMPLETED',
        sets: {
          some: { exerciseKey, completed: true },
        },
      },
      select: {
        id: true,
        title: true,
        startedAt: true,
        sets: {
          where: { exerciseKey },
          orderBy: [{ setNumber: 'asc' }],
        },
      },
      orderBy: [{ startedAt: 'desc' }],
      take: limit,
    });
  }

  findMemberWorkoutByMemberId(memberId: string) {
    return this.db.memberWorkout.findUnique({
      where: { memberId },
    });
  }

  saveNewSession(
    data: {
      clientSessionId: string | null;
      branchId: string | null;
      memberId: string;
      sourceRoutineId: string | null;
      routineDayName: string | null;
      title: string;
      startedAt: Date;
      endedAt: Date | null;
      durationSeconds: number;
      totalVolumeKg: number;
      totalSets: number;
      completedSets: number;
      notes: string | null;
      bodyWeightKg: number | null;
      effortMode: string;
      isBackfill: boolean;
      status: string;
    },
    sets: PersistWorkoutSetData[]
  ) {
    return this.db.workoutSession.create({
      data: {
        ...data,
        sets: {
          create: sets,
        },
      },
      select: SESSION_LIST_SELECT,
    });
  }

  updateSessionWithOptionalSets(
    id: string,
    data: Record<string, any>,
    sets?: PersistWorkoutSetData[]
  ) {
    return this.db.$transaction(async (tx) => {
      if (sets) {
        await tx.workoutSetLog.deleteMany({ where: { sessionId: id } });
      }
      return tx.workoutSession.update({
        where: { id },
        data: {
          ...data,
          ...(sets ? { sets: { create: sets } } : {}),
        },
        select: SESSION_LIST_SELECT,
      });
    });
  }

  deleteSessionById(id: string) {
    return this.db.workoutSession.delete({ where: { id } });
  }

  async syncPersonalRecordsAndFlags(
    memberId: string,
    branchId: string | null,
    records: PersonalRecordCandidate[],
    prSetIds: Set<string>,
    previousPrStates: Array<{ id: string; isPr: boolean }>
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.exercisePersonalRecord.deleteMany({ where: { memberId } });
      if (records.length > 0) {
        await tx.exercisePersonalRecord.createMany({
          data: records.map((rec) => ({
            branchId,
            memberId,
            exerciseId: rec.exerciseId,
            exerciseKey: rec.exerciseKey,
            exerciseName: rec.exerciseName,
            recordType: rec.recordType,
            value: rec.value,
            weightKg: rec.weightKg,
            reps: rec.reps,
            sessionId: rec.sessionId,
            achievedAt: rec.achievedAt,
          })),
        });
      }

      const toEnable: string[] = [];
      const toDisable: string[] = [];
      for (const s of previousPrStates) {
        const shouldBePr = prSetIds.has(s.id);
        if (shouldBePr && !s.isPr) toEnable.push(s.id);
        if (!shouldBePr && s.isPr) toDisable.push(s.id);
      }

      if (toEnable.length > 0) {
        await tx.workoutSetLog.updateMany({
          where: { id: { in: toEnable } },
          data: { isPr: true },
        });
      }
      if (toDisable.length > 0) {
        await tx.workoutSetLog.updateMany({
          where: { id: { in: toDisable } },
          data: { isPr: false },
        });
      }
    });
  }

  updateMemberWorkoutDays(memberId: string, assignedDays: unknown, updatedBy: string) {
    return this.db.memberWorkout.update({
      where: { memberId },
      data: {
        assignedDays: assignedDays as Prisma.InputJsonValue,
        updatedBy,
      },
    });
  }
}

export const workoutSessionRepository = new WorkoutSessionRepository();
