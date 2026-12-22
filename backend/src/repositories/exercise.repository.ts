import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { PRIMARY_BRANCH_ID, TenantScope } from '../utils/tenant';

export interface ExerciseListFilters {
  muscleGroup?: string;
  equipment?: string;
  era?: string;
  search?: string;
  tenant?: TenantScope;
}

export interface AssignedWorkoutExerciseInput {
  exerciseId: string;
  sets: number;
  reps: string;
  restSeconds?: number;
  supersetGroup?: string;
  supersetRestSeconds?: number;
  backupExerciseId?: string;
  targetRpe?: number;
  targetRir?: number;
  perSide?: boolean;
  notes?: string;
}

export interface AssignedWorkoutDayInput {
  dayName: string;
  dayNote?: string;
  exercises: AssignedWorkoutExerciseInput[];
}

export class ExerciseRepository {
  constructor(private readonly db = prisma) {}

  findExercises(filters: ExerciseListFilters) {
    const andClauses: Record<string, any>[] = [];

    if (filters.tenant && !filters.tenant.isGlobalView && filters.tenant.branchId) {
      andClauses.push({
        OR: [{ isGlobal: true }, { branchId: filters.tenant.branchId }],
      });
    }

    if (filters.muscleGroup) {
      andClauses.push({ muscleGroup: filters.muscleGroup });
    }
    if (filters.equipment) {
      andClauses.push({ equipment: filters.equipment });
    }
    if (filters.era) {
      andClauses.push({ era: filters.era });
    }
    if (filters.search) {
      const term = filters.search.trim();
      if (term) {
        andClauses.push({
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { formCue: { contains: term, mode: 'insensitive' } },
          ],
        });
      }
    }

    const where = andClauses.length > 0 ? { AND: andClauses } : {};

    return this.db.exercise.findMany({
      where,
      orderBy: [{ isGlobal: 'desc' }, { era: 'asc' }, { muscleGroup: 'asc' }, { name: 'asc' }],
    });
  }

  findExercisesByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.exercise.findMany({
      where: { id: { in: ids } },
    });
  }

  async findDuplicateExercise(name: string, branchId?: string | null) {
    const trimmed = name.trim();
    const scopeWhere = branchId
      ? { OR: [{ isGlobal: true }, { branchId }] }
      : { isGlobal: true };
    if (typeof this.db.exercise.findFirst === 'function') {
      return this.db.exercise.findFirst({
        where: {
          AND: [scopeWhere, { name: { equals: trimmed, mode: 'insensitive' } }],
        },
        select: { id: true, name: true },
      });
    }
    const normalized = trimmed.toLowerCase();
    const candidates = await this.db.exercise.findMany({
      where: scopeWhere,
      select: { id: true, name: true },
    });
    return candidates.find((c) => c.name.trim().toLowerCase() === normalized) ?? null;
  }

  createExercise(data: {
    name: string;
    muscleGroup: string;
    equipment: string;
    era: string;
    difficulty: string;
    defaultSets: number;
    defaultReps: string;
    formCue: string;
    isGlobal: boolean;
    branchId: string | null;
  }) {
    return this.db.exercise.create({ data });
  }

  findMemberProfileByAnyId(targetId: string) {
    return this.db.memberProfile.findFirst({
      where: {
        OR: [{ id: targetId }, { userId: targetId }],
      },
      select: {
        id: true,
        userId: true,
        branchId: true,
        memberId: true,
      },
    });
  }

  findMemberWorkoutByMemberId(memberProfileId: string) {
    return this.db.memberWorkout.findUnique({
      where: { memberId: memberProfileId },
    });
  }

  upsertMemberWorkout(data: {
    memberId: string;
    branchId: string | null;
    planTitle: string;
    routineNote?: string | null;
    assignedDays: AssignedWorkoutDayInput[];
    updatedBy?: string;
  }) {
    const effectiveBranchId = data.branchId ?? PRIMARY_BRANCH_ID;
    const serializedDays = data.assignedDays as unknown as Prisma.InputJsonValue;

    return this.db.memberWorkout.upsert({
      where: { memberId: data.memberId },
      update: {
        branchId: effectiveBranchId,
        planTitle: data.planTitle,
        routineNote: data.routineNote ?? null,
        assignedDays: serializedDays,
        updatedBy: data.updatedBy ?? null,
      },
      create: {
        memberId: data.memberId,
        branchId: effectiveBranchId,
        planTitle: data.planTitle,
        routineNote: data.routineNote ?? null,
        assignedDays: serializedDays,
        updatedBy: data.updatedBy ?? null,
      },
    });
  }
}

export const exerciseRepository = new ExerciseRepository();
