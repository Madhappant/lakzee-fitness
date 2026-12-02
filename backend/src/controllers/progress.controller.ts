import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { progressService } from '../services/progress.service';
import { sendSuccess } from '../utils/response';

export const getMemberProgress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = req.params.id as string;
  const result = await progressService.getMemberProgress(targetId, req.user, req.tenant);
  return sendSuccess(res, { data: result });
});

export const logMemberProgress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = req.params.id as string;
  const created = await progressService.logMemberProgress(targetId, req.body, req.user, req.tenant);

  auditService.record({
    branchId: created.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'BODY_PROGRESS_LOGGED',
    targetId: created.memberId,
    ipAddress: req.ip,
    description: `Logged body measurement (${created.entry.weightKg} kg) for member ${created.memberId}`,
    metadata: {
      entryId: created.entry.id,
      weightKg: created.entry.weightKg,
      bodyFatPercent: created.entry.bodyFatPercent,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: created.entry });
});

export const deleteMemberProgress = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = req.params.id as string;
  const entryId = req.params.entryId as string;
  const removed = await progressService.deleteMemberProgressEntry(
    targetId,
    entryId,
    req.user,
    req.tenant
  );

  auditService.record({
    branchId: removed.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'BODY_PROGRESS_DELETED',
    targetId: removed.deletedId,
    ipAddress: req.ip,
    description: `Removed body measurement entry ${removed.deletedId} for member ${removed.memberId}`,
    metadata: { memberId: removed.memberId },
  });

  return sendSuccess(res, { message: 'Measurement entry deleted successfully' });
});
