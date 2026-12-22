import {
  AssignedWorkoutDayInput,
  ExerciseRepository,
  exerciseRepository,
} from '../repositories/exercise.repository';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { assertBranchOwnership, PRIMARY_BRANCH_ID, resolveWriteBranchId, TenantScope } from '../utils/tenant';

export interface CreateExerciseInput {
  name: string;
  muscleGroup: string;
  equipment: string;
  era: string;
  difficulty: string;
  defaultSets: number;
  defaultReps: string;
  formCue: string;
}

export interface UpsertMemberWorkoutInput {
  planTitle: string;
  routineNote?: string;
  assignedDays: AssignedWorkoutDayInput[];
}

export class ExerciseService {
  constructor(private readonly repo: ExerciseRepository = exerciseRepository) {}

  listExercises(
    filters: {
      muscleGroup?: string;
      equipment?: string;
      era?: string;
      search?: string;
    },
    tenant?: TenantScope
  ) {
    return this.repo.findExercises({
      ...filters,
      tenant,
    });
  }

  async createCustomExercise(
    input: CreateExerciseInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const isGlobalSuperAdmin = tenant?.actorRole === 'SUPER_ADMIN' && tenant.isGlobalView;
    const branchId = isGlobalSuperAdmin
      ? null
      : resolveWriteBranchId({
          userRole: tenant?.actorRole ?? requester?.role,
          userBranchId: requester?.branchId,
          requestedBranchId: tenant?.branchId,
          fallbackBranchId: PRIMARY_BRANCH_ID,
        });

    const duplicate = await this.repo.findDuplicateExercise(input.name, branchId);
    if (duplicate) {
      throw new BadRequestError(`An exercise named "${duplicate.name}" already exists`, 'DUPLICATE_EXERCISE');
    }

    return this.repo.createExercise({
      ...input,
      isGlobal: isGlobalSuperAdmin,
      branchId,
    });
  }

  private async hydrateAssignedWorkout(workout: any) {
    if (!workout) return null;

    const rawDays: AssignedWorkoutDayInput[] = Array.isArray(workout.assignedDays)
      ? workout.assignedDays
      : [];

    const exerciseIds = Array.from(
      new Set(
        rawDays.flatMap((day) =>
          Array.isArray(day.exercises) ? day.exercises.map((item) => item.exerciseId) : []
        )
      )
    );

    const exercises = await this.repo.findExercisesByIds(exerciseIds);
    const exerciseMap = new Map(exercises.map((ex) => [ex.id, ex]));

    const populatedDays = rawDays.map((day) => ({
      dayName: day.dayName,
      dayNote: day.dayNote ?? '',
      exercises: (Array.isArray(day.exercises) ? day.exercises : []).map((item) => {
        const detail = exerciseMap.get(item.exerciseId) ?? null;
        return {
          exerciseId: item.exerciseId,
          sets: item.sets,
          reps: item.reps,
          restSeconds: item.restSeconds ?? null,
          supersetGroup: item.supersetGroup ?? null,
          supersetRestSeconds: item.supersetRestSeconds ?? null,
          backupExerciseId: item.backupExerciseId ?? null,
          targetRpe: item.targetRpe ?? null,
          targetRir: item.targetRir ?? null,
          perSide: Boolean(item.perSide),
          notes: item.notes ?? '',
          exercise: detail
            ? {
                id: detail.id,
                name: detail.name,
                muscleGroup: detail.muscleGroup,
                equipment: detail.equipment,
                era: detail.era,
                difficulty: detail.difficulty,
                defaultSets: detail.defaultSets,
                defaultReps: detail.defaultReps,
                formCue: detail.formCue,
                isGlobal: detail.isGlobal,
              }
            : null,
        };
      }),
    }));

    return {
      id: workout.id,
      branchId: workout.branchId,
      memberId: workout.memberId,
      planTitle: workout.planTitle,
      routineNote: workout.routineNote ?? null,
      assignedDays: populatedDays,
      updatedBy: workout.updatedBy ?? null,
      createdAt: workout.createdAt,
      updatedAt: workout.updatedAt,
    };
  }

  async getMemberWorkout(
    targetId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    if (requester?.role === 'MEMBER' && profile.userId !== requester.id) {
      throw new ForbiddenError('Forbidden: You can only view your own workout plan');
    }

    assertBranchOwnership(profile.branchId, {
      branchId: tenant?.branchId,
      isGlobalView: tenant?.isGlobalView,
      role: tenant?.actorRole ?? requester?.role,
      userBranchId: requester?.branchId,
    });

    const workout = await this.repo.findMemberWorkoutByMemberId(profile.id);
    return this.hydrateAssignedWorkout(workout);
  }

  async upsertMemberWorkout(
    targetId: string,
    input: UpsertMemberWorkoutInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    assertBranchOwnership(profile.branchId, {
      branchId: tenant?.branchId,
      isGlobalView: tenant?.isGlobalView,
      role: tenant?.actorRole ?? requester?.role,
      userBranchId: requester?.branchId,
    });

    const memberBranchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    const requestedIds = Array.from(
      new Set(
        input.assignedDays.flatMap((day) => day.exercises.map((item) => item.exerciseId))
      )
    );

    if (requestedIds.length > 0) {
      const found = await this.repo.findExercisesByIds(requestedIds);
      const foundMap = new Map(found.map((ex) => [ex.id, ex]));

      for (const id of requestedIds) {
        const ex = foundMap.get(id);
        if (!ex) {
          throw new BadRequestError(`Referenced exercise "${id}" does not exist`, 'INVALID_EXERCISE');
        }
        if (!ex.isGlobal && ex.branchId && ex.branchId !== memberBranchId) {
          throw new ForbiddenError('Forbidden: Exercise belongs to a different branch');
        }
      }
    }

    const sanitizedDays: AssignedWorkoutDayInput[] = input.assignedDays.map((day) => ({
      dayName: day.dayName.trim(),
      ...(day.dayNote ? { dayNote: day.dayNote.trim() } : {}),
      exercises: day.exercises.map((item) => ({
        exerciseId: item.exerciseId,
        sets: item.sets,
        reps: item.reps.trim(),
        ...(item.restSeconds !== undefined ? { restSeconds: item.restSeconds } : {}),
        ...(item.supersetGroup ? { supersetGroup: item.supersetGroup.trim() } : {}),
        ...(item.supersetRestSeconds !== undefined
          ? { supersetRestSeconds: item.supersetRestSeconds }
          : {}),
        ...(item.backupExerciseId ? { backupExerciseId: item.backupExerciseId.trim() } : {}),
        ...(item.targetRpe !== undefined ? { targetRpe: item.targetRpe } : {}),
        ...(item.targetRir !== undefined ? { targetRir: item.targetRir } : {}),
        ...(item.perSide !== undefined ? { perSide: Boolean(item.perSide) } : {}),
        ...(item.notes ? { notes: item.notes.trim() } : {}),
      })),
    }));

    const saved = await this.repo.upsertMemberWorkout({
      memberId: profile.id,
      branchId: memberBranchId,
      planTitle: input.planTitle.trim(),
      routineNote: input.routineNote?.trim() || null,
      assignedDays: sanitizedDays,
      updatedBy: requester?.id,
    });

    return this.hydrateAssignedWorkout(saved);
  }
}

export const exerciseService = new ExerciseService();
