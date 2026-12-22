import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { workoutSessionService } from '../services/workout-session.service';
import { sendSuccess } from '../utils/response';

export const getMyWorkoutSessions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = (req.validated?.query ?? req.query) as {
    limit?: number;
    from?: string;
    to?: string;
    status?: string;
  };
  const sessions = await workoutSessionService.listMySessions(req.user?.id, query);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: sessions, meta: { total: sessions.length } });
});

export const getMyWorkoutSessionById = asyncHandler(async (req: AuthRequest, res: Response) => {
  const session = await workoutSessionService.getMySessionById(
    req.user?.id,
    String(req.params.id)
  );
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: session });
});

export const createMyWorkoutSession = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await workoutSessionService.saveMySession(req.user?.id, req.body);

  if (!result.deduplicated) {
    auditService.record({
      branchId: result.session.branchId ?? req.tenant?.branchId,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: 'WORKOUT_SESSION_LOGGED',
      targetId: result.session.id,
      ipAddress: req.ip,
      description: `Logged workout "${result.session.title}" (${result.session.completedSets} sets, ${result.session.totalVolumeKg} kg)`,
      metadata: {
        status: result.session.status,
        newPrCount: result.newPrs.length,
        isBackfill: result.session.isBackfill,
      },
    });
  }

  return sendSuccess(res, {
    statusCode: result.deduplicated ? 200 : 201,
    data: result.session,
    meta: {
      newPrs: result.newPrs,
      deduplicated: result.deduplicated,
    },
  });
});

export const patchMyWorkoutSession = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await workoutSessionService.updateMySession(
    req.user?.id,
    String(req.params.id),
    req.body
  );
  return sendSuccess(res, { data: updated });
});

export const deleteMyWorkoutSession = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await workoutSessionService.deleteMySession(
    req.user?.id,
    String(req.params.id)
  );
  return sendSuccess(res, { data: result });
});

export const getMyWorkoutPrs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const records = await workoutSessionService.getMyPersonalRecords(req.user?.id);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: records, meta: { total: records.length } });
});

export const getMyExerciseHistory = asyncHandler(async (req: AuthRequest, res: Response) => {
  const history = await workoutSessionService.getMyExerciseHistory(
    req.user?.id,
    String(req.params.exerciseKey)
  );
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: history });
});

export const applySessionChangesToRoutine = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const saved = await workoutSessionService.applyRoutinePatchFromSession(
      req.user?.id,
      String(req.params.id),
      req.body
    );

    auditService.record({
      branchId: saved.branchId ?? req.tenant?.branchId,
      actorId: req.user?.id,
      actorRole: req.user?.role,
      action: 'MEMBER_ROUTINE_UPDATED_FROM_SESSION',
      targetId: saved.memberId,
      ipAddress: req.ip,
      description: `Member updated routine day "${req.body.dayName}" from logged workout`,
    });

    return sendSuccess(res, { data: saved });
  }
);

export const getMemberWorkoutSessions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = (req.validated?.query ?? req.query) as {
    limit?: number;
    from?: string;
    to?: string;
    status?: string;
  };
  const sessions = await workoutSessionService.listMemberSessions(
    String(req.params.id),
    query,
    req.user,
    req.tenant
  );
  return sendSuccess(res, { data: sessions, meta: { total: sessions.length } });
});

export const getMemberWorkoutPrs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const records = await workoutSessionService.getMemberPersonalRecords(
    String(req.params.id),
    req.user,
    req.tenant
  );
  return sendSuccess(res, { data: records, meta: { total: records.length } });
});
