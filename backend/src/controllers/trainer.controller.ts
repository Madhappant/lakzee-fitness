import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { trainerService } from '../services/trainer.service';
import { sendSuccess } from '../utils/response';

export const getTrainers = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await trainerService.listTrainers(req.user, req.tenant);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, { data: result });
});

export const createTrainer = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await trainerService.createTrainer(req.body, req.user, req.tenant);

  auditService.record({
    branchId: created.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'TRAINER_CREATED',
    targetId: created.id,
    ipAddress: req.ip,
    description: `Added trainer "${created.name}" (${created.commissionModel})`,
    metadata: {
      commissionModel: created.commissionModel,
      commissionRate: created.commissionRate,
      baseSalaryInPaise: created.baseSalaryInPaise,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: created });
});

export const updateTrainer = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await trainerService.updateTrainer(
    String(req.params.id),
    req.body,
    req.user,
    req.tenant
  );

  auditService.record({
    branchId: updated.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'TRAINER_UPDATED',
    targetId: updated.id,
    ipAddress: req.ip,
    description: `Updated trainer "${updated.name}" profile / compensation`,
    metadata: { commissionModel: updated.commissionModel, status: updated.status },
  });

  return sendSuccess(res, { data: updated });
});

export const patchTrainerStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const updated = await trainerService.updateTrainerStatus(
    String(req.params.id),
    req.body.status,
    req.user,
    req.tenant
  );

  auditService.record({
    branchId: updated.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'TRAINER_STATUS_CHANGED',
    targetId: updated.id,
    ipAddress: req.ip,
    description: `Updated trainer "${updated.name}" status to ${updated.status}`,
    metadata: { status: updated.status },
  });

  return sendSuccess(res, { data: updated });
});

export const assignPtMember = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await trainerService.assignMemberToTrainer(
    String(req.params.id),
    req.body,
    req.user,
    req.tenant
  );

  auditService.record({
    branchId: result.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'PT_MEMBER_ASSIGNED',
    targetId: result.assignment.id,
    ipAddress: req.ip,
    description: `Assigned ${result.memberName} to ${result.trainerName} (${result.assignment.packageTitle} · ${result.assignment.totalSessions} sessions)`,
    metadata: {
      trainerId: String(req.params.id),
      memberId: result.assignment.memberId,
      packageFeeInPaise: result.assignment.packageFeeInPaise,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: result.assignment });
});

export const getTrainerMembers = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await trainerService.getTrainerMembers(
    String(req.params.id),
    req.user,
    req.tenant
  );
  return sendSuccess(res, { data: result });
});

export const getTrainerSessions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await trainerService.getTrainerSessions(
    String(req.params.id),
    req.user,
    req.tenant
  );
  return sendSuccess(res, { data: result });
});

export const logPtSession = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await trainerService.logPtSession(req.body, req.user, req.tenant);

  auditService.record({
    branchId: result.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'PT_SESSION_LOGGED',
    targetId: result.session.id,
    ipAddress: req.ip,
    description: `Logged PT session (${result.session.status}) for ${result.memberName} with ${result.trainerName} (${result.assignment.completedSessions}/${result.assignment.totalSessions})`,
    metadata: {
      assignmentId: result.assignment.id,
      trainerId: result.session.trainerId,
      memberId: result.session.memberId,
      completedSessions: result.assignment.completedSessions,
      totalSessions: result.assignment.totalSessions,
      assignmentStatus: result.assignment.status,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: result });
});

export const getTrainerCommissions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = (req.validated?.query ?? req.query) as { month?: string };
  const result = await trainerService.getMonthlyCommissions(query.month, req.user, req.tenant);
  return sendSuccess(res, { data: result });
});

export const markTrainerPayoutPaid = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await trainerService.markTrainerPayoutPaid(
    String(req.params.id),
    req.body,
    req.user,
    req.tenant
  );

  auditService.record({
    branchId: result.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'TRAINER_PAYOUT_PAID',
    targetId: result.payout.id,
    ipAddress: req.ip,
    description: `Marked ${result.payout.month} payout PAID for ${result.trainerName} (${result.payout.totalPayableInPaise} paise via ${result.payout.paymentMethod})`,
    metadata: {
      trainerId: result.payout.trainerId,
      month: result.payout.month,
      totalPayableInPaise: result.payout.totalPayableInPaise,
      paymentMethod: result.payout.paymentMethod,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: result.payout });
});
