import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { exerciseService } from '../services/exercise.service';
import { sendSuccess } from '../utils/response';

export const getExercises = asyncHandler(async (req: AuthRequest, res: Response) => {
  const filters = (req.validated?.query ?? req.query) as {
    muscleGroup?: string;
    equipment?: string;
    era?: string;
    search?: string;
  };
  const exercises = await exerciseService.listExercises(filters, req.tenant);
  return sendSuccess(res, { data: exercises });
});

export const createExercise = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await exerciseService.createCustomExercise(req.body, req.user, req.tenant);

  auditService.record({
    branchId: created.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'EXERCISE_CREATED',
    targetId: created.id,
    ipAddress: req.ip,
    description: `Created custom exercise "${created.name}" (${created.muscleGroup} · ${created.era})`,
    metadata: { equipment: created.equipment, era: created.era, isGlobal: created.isGlobal },
  });

  return sendSuccess(res, { statusCode: 201, data: created });
});

export const getMemberWorkouts = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = req.params.id as string;
  const workout = await exerciseService.getMemberWorkout(targetId, req.user, req.tenant);
  return sendSuccess(res, { data: workout });
});

export const putMemberWorkouts = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = req.params.id as string;
  const saved = await exerciseService.upsertMemberWorkout(targetId, req.body, req.user, req.tenant);

  auditService.record({
    branchId: saved?.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'MEMBER_WORKOUT_UPDATED',
    targetId: saved?.memberId ?? targetId,
    ipAddress: req.ip,
    description: `Assigned workout plan "${saved?.planTitle ?? req.body.planTitle}" to member`,
    metadata: { dayCount: saved?.assignedDays?.length ?? 0 },
  });

  return sendSuccess(res, { data: saved });
});
