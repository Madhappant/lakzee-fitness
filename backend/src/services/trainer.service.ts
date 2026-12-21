import {
  TrainerEntity,
  TrainerRepository,
  trainerRepository,
} from '../repositories/trainer.repository';
import { CACHE_KEYS, invalidateTenantCacheScopes, memoryCache } from '../utils/cache';
import { AppError, BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { roleHasPermission } from '../middlewares/auth.middleware';
import {
  assertBranchOwnership,
  PRIMARY_BRANCH_ID,
  resolveWriteBranchId,
  scopedCacheKey,
  TenantScope,
} from '../utils/tenant';

export type TrainerCommissionModel = 'PERCENTAGE_OF_PT' | 'FLAT_PER_SESSION' | 'HYBRID';

export interface CreateTrainerInput {
  name: string;
  phone?: string;
  email?: string;
  userId?: string;
  specializations?: string[];
  certification?: string;
  baseSalaryInPaise: number;
  commissionModel: TrainerCommissionModel;
  commissionRate: number;
  sessionRateInPaise?: number;
  status?: 'ACTIVE' | 'INACTIVE';
  joinedAt?: string;
}

export interface UpdateTrainerInput {
  name?: string;
  phone?: string;
  email?: string;
  userId?: string;
  specializations?: string[];
  certification?: string;
  baseSalaryInPaise?: number;
  commissionModel?: TrainerCommissionModel;
  commissionRate?: number;
  sessionRateInPaise?: number;
  status?: 'ACTIVE' | 'INACTIVE';
  joinedAt?: string;
}

export interface AssignPtMemberInput {
  memberId: string;
  packageTitle: string;
  totalSessions: number;
  packageFeeInPaise: number;
  startDate?: string;
  expiryDate: string;
  paymentId?: string;
}

export interface LogPtSessionInput {
  assignmentId: string;
  sessionDate?: string;
  durationMinutes?: number;
  status?: 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  countNoShowAsUsed?: boolean;
  notes?: string;
}

export function normalizeMonthKey(
  monthInput?: string | null,
  referenceNow: Date = new Date()
): { month: string; monthStart: Date; monthEnd: Date } {
  let year = referenceNow.getUTCFullYear();
  let monthIndex = referenceNow.getUTCMonth();

  if (monthInput && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthInput.trim())) {
    const [yStr, mStr] = monthInput.trim().split('-');
    year = Number(yStr);
    monthIndex = Number(mStr) - 1;
  }

  const month = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const monthStart = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const monthEnd = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0));
  return { month, monthStart, monthEnd };
}

export function computeAssignmentRemainingAndStatus(
  assignment: {
    totalSessions: number;
    completedSessions: number;
    expiryDate: Date | string;
    status: string;
  },
  nowMs: number = Date.now()
): {
  remainingSessions: number;
  effectiveStatus: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  isLowSessions: boolean;
} {
  const remainingSessions = Math.max(0, assignment.totalSessions - assignment.completedSessions);
  const expiryEnd = new Date(assignment.expiryDate);
  expiryEnd.setHours(23, 59, 59, 999);

  let effectiveStatus: 'ACTIVE' | 'COMPLETED' | 'EXPIRED' = 'ACTIVE';
  if (assignment.status === 'COMPLETED' || assignment.completedSessions >= assignment.totalSessions) {
    effectiveStatus = 'COMPLETED';
  } else if (assignment.status === 'EXPIRED' || expiryEnd.getTime() < nowMs) {
    effectiveStatus = 'EXPIRED';
  }

  const isLowSessions = effectiveStatus === 'ACTIVE' && remainingSessions > 0 && remainingSessions <= 3;

  return {
    remainingSessions,
    effectiveStatus,
    isLowSessions,
  };
}

/**
 * Pure integer-paise FinOps monthly commission computation seam.
 * Guarantees exact integer paise math with zero floating-point drift and respects locked PAID ledgers.
 */
export function computeTrainerMonthlyCommission(params: {
  trainer: {
    id: string;
    branchId?: string | null;
    name: string;
    commissionModel: string;
    commissionRate: number;
    sessionRateInPaise?: number;
    baseSalaryInPaise: number;
    status: string;
  };
  month: string;
  ptRevenueInPaise: number;
  ptPackagesCount: number;
  sessionsCompleted: number;
  existingPayout?: {
    id: string;
    baseSalaryInPaise: number;
    sessionsCompleted: number;
    commissionEarnedInPaise: number;
    totalPayableInPaise: number;
    status: string;
    paidAt?: Date | null;
    paymentMethod?: string | null;
    notes?: string | null;
  } | null;
}) {
  const { trainer, month, ptRevenueInPaise, ptPackagesCount, sessionsCompleted, existingPayout } = params;
  const baseSalaryInPaise = Math.trunc(trainer.baseSalaryInPaise || 0);
  const commissionRate = Math.trunc(trainer.commissionRate || 0);
  const sessionRateInPaise = Math.trunc(trainer.sessionRateInPaise || 0);

  if (existingPayout && existingPayout.status === 'PAID') {
    return {
      trainerId: trainer.id,
      trainerName: trainer.name,
      trainerStatus: trainer.status,
      branchId: trainer.branchId ?? PRIMARY_BRANCH_ID,
      month,
      commissionModel: trainer.commissionModel,
      commissionRate,
      sessionRateInPaise,
      ptPackagesCount,
      ptRevenueInPaise: Math.trunc(ptRevenueInPaise),
      sessionsCompleted: existingPayout.sessionsCompleted,
      baseSalaryInPaise: existingPayout.baseSalaryInPaise,
      commissionEarnedInPaise: existingPayout.commissionEarnedInPaise,
      totalPayableInPaise: existingPayout.totalPayableInPaise,
      status: 'PAID' as const,
      payoutId: existingPayout.id,
      paidAt: existingPayout.paidAt ?? null,
      paymentMethod: existingPayout.paymentMethod ?? null,
      notes: existingPayout.notes ?? null,
    };
  }

  let commissionEarnedInPaise = 0;
  if (trainer.commissionModel === 'PERCENTAGE_OF_PT') {
    commissionEarnedInPaise = Math.round((Math.trunc(ptRevenueInPaise) * commissionRate) / 100);
  } else if (trainer.commissionModel === 'FLAT_PER_SESSION') {
    commissionEarnedInPaise = Math.trunc(sessionsCompleted) * commissionRate;
  } else if (trainer.commissionModel === 'HYBRID') {
    const ptShare = Math.round((Math.trunc(ptRevenueInPaise) * commissionRate) / 100);
    const sessionShare = Math.trunc(sessionsCompleted) * sessionRateInPaise;
    commissionEarnedInPaise = ptShare + sessionShare;
  }

  const totalPayableInPaise = baseSalaryInPaise + commissionEarnedInPaise;

  return {
    trainerId: trainer.id,
    trainerName: trainer.name,
    trainerStatus: trainer.status,
    branchId: trainer.branchId ?? PRIMARY_BRANCH_ID,
    month,
    commissionModel: trainer.commissionModel,
    commissionRate,
    sessionRateInPaise,
    ptPackagesCount,
    ptRevenueInPaise: Math.trunc(ptRevenueInPaise),
    sessionsCompleted: Math.trunc(sessionsCompleted),
    baseSalaryInPaise,
    commissionEarnedInPaise,
    totalPayableInPaise,
    status: 'PENDING' as const,
    payoutId: existingPayout?.id ?? null,
    paidAt: null,
    paymentMethod: null,
    notes: existingPayout?.notes ?? null,
  };
}

export class TrainerService {
  constructor(private readonly repo: TrainerRepository = trainerRepository) {}

  private assertScope(
    branchId: string | null | undefined,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    assertBranchOwnership(branchId, {
      branchId: tenant?.branchId,
      isGlobalView: tenant?.isGlobalView,
      role: tenant?.actorRole ?? requester?.role,
      userBranchId: requester?.branchId,
    });
  }

  async listTrainers(
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const scopeBranch = tenant?.isGlobalView
      ? null
      : (tenant?.branchId ?? requester?.branchId ?? PRIMARY_BRANCH_ID);
    const { month, monthStart, monthEnd } = normalizeMonthKey();
    const canUseCache = this.repo === trainerRepository;
    const cacheKey = `${scopedCacheKey(CACHE_KEYS.TRAINERS_LIST, scopeBranch)}:${month}`;
    const isPayrollAdmin =
      !requester?.role || roleHasPermission(requester.role, ['SUPER_ADMIN', 'BRANCH_ADMIN']);
    const result = canUseCache ? await memoryCache.getDistributed<any>(cacheKey, 45) : null;
    let payloadResult = result;
    if (!payloadResult) {
      const { trainers, activeAssignments, monthSessions } =
        await this.repo.listTrainersWithSummary(scopeBranch, monthStart, monthEnd);

      const assignmentsByTrainer = new Map<string, typeof activeAssignments>();
      const activePtMemberIds = new Set<string>();
      const nowMs = Date.now();

      for (const assign of activeAssignments) {
        const { effectiveStatus } = computeAssignmentRemainingAndStatus(assign, nowMs);
        if (effectiveStatus !== 'ACTIVE') continue;
        activePtMemberIds.add(assign.memberId);
        const list = assignmentsByTrainer.get(assign.trainerId) ?? [];
        list.push(assign);
        assignmentsByTrainer.set(assign.trainerId, list);
      }

      const sessionsByTrainer = new Map<string, number>();
      for (const s of monthSessions) {
        sessionsByTrainer.set(s.trainerId, (sessionsByTrainer.get(s.trainerId) ?? 0) + 1);
      }

      const items = trainers.map((t: TrainerEntity) => {
        const activeList = assignmentsByTrainer.get(t.id) ?? [];
        const distinctMembers = new Set(activeList.map((a) => a.memberId));
        return {
          ...t,
          activeClientsCount: distinctMembers.size,
          activeAssignmentsCount: activeList.length,
          sessionsThisMonth: sessionsByTrainer.get(t.id) ?? 0,
        };
      });

      payloadResult = {
        trainers: items,
        summary: {
          month,
          totalTrainers: trainers.length,
          activeTrainers: trainers.filter((t) => t.status === 'ACTIVE').length,
          activePtMembers: activePtMemberIds.size,
          sessionsCompletedThisMonth: monthSessions.length,
        },
      };
      if (canUseCache) {
        memoryCache.set(cacheKey, payloadResult, 45);
      }
    }

    if (isPayrollAdmin) {
      return payloadResult;
    }
    return {
      ...payloadResult,
      trainers: payloadResult.trainers.map((t: any) =>
        requester?.role === 'TRAINER' && t.userId && t.userId === requester.id
          ? t
          : {
              ...t,
              baseSalaryInPaise: 0,
              commissionRate: 0,
              sessionRateInPaise: 0,
            }
      ),
    };
  }

  async createTrainer(
    input: CreateTrainerInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const branchId = resolveWriteBranchId({
      userRole: tenant?.actorRole ?? requester?.role,
      userBranchId: requester?.branchId,
      requestedBranchId: tenant?.branchId,
      fallbackBranchId: PRIMARY_BRANCH_ID,
    });
    if (input.userId?.trim() && typeof (this.repo as any).findTrainerByUserId === 'function') {
      const linked = await (this.repo as any).findTrainerByUserId(input.userId.trim());
      if (linked) {
        throw new AppError('This user account is already linked to another trainer', 409, 'DUPLICATE_TRAINER_USER');
      }
    }

    if (input.userId) {
      const user = await this.repo.findUserById(input.userId);
      if (!user) {
        throw new NotFoundError('Linked staff user not found');
      }
      if ((user.branchId ?? PRIMARY_BRANCH_ID) !== branchId) {
        throw new ForbiddenError('Cannot link a user from another branch');
      }
    }

    const created = await this.repo.createTrainer({
      branchId,
      userId: input.userId ?? null,
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      specializations: Array.from(
        new Set((input.specializations ?? []).map((s) => s.trim()).filter(Boolean))
      ),
      certification: input.certification?.trim() || null,
      baseSalaryInPaise: Math.trunc(input.baseSalaryInPaise || 0),
      commissionModel: input.commissionModel,
      commissionRate: Math.trunc(input.commissionRate || 0),
      sessionRateInPaise: Math.trunc(input.sessionRateInPaise || 0),
      status: input.status ?? 'ACTIVE',
      joinedAt: input.joinedAt ? new Date(input.joinedAt) : new Date(),
    });

    invalidateTenantCacheScopes(branchId, 'trainers', 'dashboard');
    return created;
  }

  async updateTrainer(
    trainerId: string,
    input: UpdateTrainerInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const existing = await this.repo.findTrainerById(trainerId);
    if (!existing) {
      throw new NotFoundError('Trainer not found');
    }

    this.assertScope(existing.branchId, requester, tenant);

    const nextModel = input.commissionModel ?? existing.commissionModel;
    const nextRate = input.commissionRate ?? existing.commissionRate;
    if ((nextModel === 'PERCENTAGE_OF_PT' || nextModel === 'HYBRID') && (nextRate < 0 || nextRate > 100)) {
      throw new BadRequestError('Percentage commission rate must be between 0 and 100');
    }

    const payload: Record<string, any> = {};
    if (input.name !== undefined) payload.name = input.name.trim();
    if (input.phone !== undefined) payload.phone = input.phone.trim() || null;
    if (input.email !== undefined) payload.email = input.email.trim() || null;
    if (input.specializations !== undefined) {
      payload.specializations = Array.from(
        new Set(input.specializations.map((s) => s.trim()).filter(Boolean))
      );
    }
    if (input.certification !== undefined) payload.certification = input.certification.trim() || null;
    if (input.baseSalaryInPaise !== undefined) {
      payload.baseSalaryInPaise = Math.trunc(input.baseSalaryInPaise);
    }
    if (input.commissionModel !== undefined) payload.commissionModel = input.commissionModel;
    if (input.commissionRate !== undefined) payload.commissionRate = Math.trunc(input.commissionRate);
    if (input.sessionRateInPaise !== undefined) {
      payload.sessionRateInPaise = Math.trunc(input.sessionRateInPaise);
    }
    if (input.status !== undefined) payload.status = input.status;
    if (input.userId !== undefined) {
      const trimmedUserId = input.userId?.trim() || null;
      if (trimmedUserId && typeof (this.repo as any).findTrainerByUserId === 'function') {
        const linked = await (this.repo as any).findTrainerByUserId(trimmedUserId);
        if (linked && linked.id !== existing.id) {
          throw new AppError('This user account is already linked to another trainer', 409, 'DUPLICATE_TRAINER_USER');
        }
      }
      payload.userId = trimmedUserId;
    }
    if (input.joinedAt !== undefined) payload.joinedAt = new Date(input.joinedAt);

    const updated = await this.repo.updateTrainer(existing.id, payload);
    invalidateTenantCacheScopes(existing.branchId ?? PRIMARY_BRANCH_ID, 'trainers', 'members');
    return updated;
  }

  async updateTrainerStatus(
    trainerId: string,
    status: 'ACTIVE' | 'INACTIVE',
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const existing = await this.repo.findTrainerById(trainerId);
    if (!existing) {
      throw new NotFoundError('Trainer not found');
    }

    this.assertScope(existing.branchId, requester, tenant);

    const updated = await this.repo.updateTrainer(existing.id, { status });
    invalidateTenantCacheScopes(existing.branchId ?? PRIMARY_BRANCH_ID, 'trainers', 'members');
    return updated;
  }

  async assignMemberToTrainer(
    trainerId: string,
    input: AssignPtMemberInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const trainer = await this.repo.findTrainerById(trainerId);
    if (!trainer) {
      throw new NotFoundError('Trainer not found');
    }
    this.assertScope(trainer.branchId, requester, tenant);

    if (trainer.status !== 'ACTIVE') {
      throw new BadRequestError('Cannot assign members to an INACTIVE trainer', 'TRAINER_INACTIVE');
    }

    const memberProfile = await this.repo.findMemberProfileByAnyId(input.memberId);
    if (!memberProfile) {
      throw new NotFoundError('Member profile not found');
    }
    this.assertScope(memberProfile.branchId, requester, tenant);

    const trainerBranch = trainer.branchId ?? PRIMARY_BRANCH_ID;
    const memberBranch = memberProfile.branchId ?? PRIMARY_BRANCH_ID;
    if (trainerBranch !== memberBranch) {
      throw new ForbiddenError('Cannot assign a member from another branch');
    }

    const startDate = input.startDate ? new Date(input.startDate) : new Date();
    const expiryDate = new Date(input.expiryDate);
    if (expiryDate.getTime() < startDate.getTime() - 86_400_000) {
      throw new BadRequestError('Expiry date must be on or after the package start date');
    }

    if (input.paymentId) {
      if (typeof (this.repo as any).findPaymentById === 'function') {
        const payment = await (this.repo as any).findPaymentById(input.paymentId);
        if (!payment) {
          throw new NotFoundError('Referenced payment record not found');
        }
        if (payment.branchId && payment.branchId !== trainerBranch) {
          throw new ForbiddenError('Referenced payment belongs to another branch');
        }
        if (payment.memberId && payment.memberId !== memberProfile.id) {
          throw new ForbiddenError('Referenced payment belongs to another member');
        }
      }
    }

    const created = await this.repo.createPtAssignmentTx({
      branchId: trainerBranch,
      memberProfileId: memberProfile.id,
      trainerId: trainer.id,
      trainerUserId: trainer.userId,
      packageTitle: input.packageTitle.trim(),
      totalSessions: Math.trunc(input.totalSessions),
      packageFeeInPaise: Math.trunc(input.packageFeeInPaise),
      startDate,
      expiryDate,
      paymentId: input.paymentId ?? null,
    });

    invalidateTenantCacheScopes(
      trainerBranch,
      'trainers',
      'members',
      'dashboard',
      'reports',
      `auth:${memberProfile.userId}`
    );

    const memberName = [memberProfile.user?.firstName, memberProfile.user?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();

    return {
      assignment: {
        ...created,
        ...computeAssignmentRemainingAndStatus(created),
      },
      trainerName: trainer.name,
      memberName: memberName || memberProfile.memberId,
      branchId: trainerBranch,
    };
  }

  async getTrainerMembers(
    trainerId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const trainer = await this.repo.findTrainerById(trainerId);
    if (!trainer) {
      throw new NotFoundError('Trainer not found');
    }
    this.assertScope(trainer.branchId, requester, tenant);

    const resolvedBranch = trainer.branchId ?? PRIMARY_BRANCH_ID;
    const assignments = await this.repo.findTrainerAssignedMembers(trainer.id, resolvedBranch);
    const nowMs = Date.now();

    return {
      trainer: {
        id: trainer.id,
        name: trainer.name,
        status: trainer.status,
      },
      assignments: assignments.map((a: any) => {
        const computed = computeAssignmentRemainingAndStatus(a, nowMs);
        const memberName = [a.member?.user?.firstName, a.member?.user?.lastName]
          .filter(Boolean)
          .join(' ')
          .trim();
        return {
          id: a.id,
          branchId: a.branchId,
          memberId: a.memberId,
          memberUserId: a.member?.userId ?? null,
          memberCode: a.member?.memberId ?? '',
          memberName: memberName || 'Member',
          memberPhone: a.member?.user?.phone ?? null,
          trainerId: a.trainerId,
          packageTitle: a.packageTitle,
          totalSessions: a.totalSessions,
          completedSessions: a.completedSessions,
          remainingSessions: computed.remainingSessions,
          isLowSessions: computed.isLowSessions,
          packageFeeInPaise: a.packageFeeInPaise,
          startDate: a.startDate,
          expiryDate: a.expiryDate,
          status: computed.effectiveStatus,
          createdAt: a.createdAt,
        };
      }),
    };
  }

  async getTrainerSessions(
    trainerId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const trainer = await this.repo.findTrainerById(trainerId);
    if (!trainer) {
      throw new NotFoundError('Trainer not found');
    }
    this.assertScope(trainer.branchId, requester, tenant);

    const resolvedBranch = trainer.branchId ?? PRIMARY_BRANCH_ID;
    const logs = await this.repo.findTrainerSessions(trainer.id, resolvedBranch);

    return logs.map((s: any) => ({
      id: s.id,
      assignmentId: s.assignmentId,
      trainerId: s.trainerId,
      memberId: s.memberId,
      memberCode: s.member?.memberId ?? '',
      memberName:
        [s.member?.user?.firstName, s.member?.user?.lastName].filter(Boolean).join(' ').trim() ||
        'Member',
      packageTitle: s.assignment?.packageTitle ?? 'PT Package',
      sessionDate: s.sessionDate,
      durationMinutes: s.durationMinutes,
      status: s.status,
      notes: s.notes ?? null,
      loggedBy: s.loggedBy ?? null,
      createdAt: s.createdAt,
    }));
  }

  async logPtSession(
    input: LogPtSessionInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const result = await this.repo.logPtSessionAtomicTx({
      assignmentId: input.assignmentId,
      sessionDate: input.sessionDate ? new Date(input.sessionDate) : new Date(),
      durationMinutes: input.durationMinutes ?? 60,
      status: input.status ?? 'COMPLETED',
      countNoShowAsUsed: Boolean(input.countNoShowAsUsed),
      notes: input.notes?.trim() || null,
      loggedBy: requester?.id ?? null,
      assertBranchScope: (branchId) => this.assertScope(branchId, requester, tenant),
    });

    invalidateTenantCacheScopes(
      result.branchId,
      'trainers',
      'members',
      'dashboard',
      'reports',
      ...(result.memberUserId ? ([`auth:${result.memberUserId}`] as const) : [])
    );

    const computed = computeAssignmentRemainingAndStatus(result.assignment);
    return {
      session: result.session,
      assignment: {
        ...result.assignment,
        ...computed,
      },
      branchId: result.branchId,
      trainerName: result.trainerName,
      memberName: result.memberName,
    };
  }

  async getMonthlyCommissions(
    monthInput: string | undefined,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const scopeBranch = tenant?.isGlobalView
      ? null
      : (tenant?.branchId ?? requester?.branchId ?? PRIMARY_BRANCH_ID);
    const { month, monthStart, monthEnd } = normalizeMonthKey(monthInput);

    const { trainers, assignmentsInMonth, completedSessionsInMonth, payoutsInMonth } =
      await this.repo.listBranchCommissionData(scopeBranch, month, monthStart, monthEnd);

    const assignmentsByTrainer = new Map<string, { revenue: number; count: number }>();
    for (const a of assignmentsInMonth) {
      const curr = assignmentsByTrainer.get(a.trainerId) ?? { revenue: 0, count: 0 };
      curr.revenue += Math.trunc(a.packageFeeInPaise || 0);
      curr.count += 1;
      assignmentsByTrainer.set(a.trainerId, curr);
    }

    const sessionsByTrainer = new Map<string, number>();
    for (const s of completedSessionsInMonth) {
      sessionsByTrainer.set(s.trainerId, (sessionsByTrainer.get(s.trainerId) ?? 0) + 1);
    }

    const payoutByTrainer = new Map<string, any>();
    for (const p of payoutsInMonth) {
      payoutByTrainer.set(p.trainerId, p);
    }

    const isPayrollAdmin =
      !requester?.role || roleHasPermission(requester.role, ['SUPER_ADMIN', 'BRANCH_ADMIN']);
    const visibleTrainers = isPayrollAdmin
      ? trainers
      : requester?.role === 'TRAINER'
        ? trainers.filter((t: TrainerEntity) => t.userId && t.userId === requester.id)
        : [];
    const entries = visibleTrainers.map((trainer: TrainerEntity) => {
      const assignAgg = assignmentsByTrainer.get(trainer.id) ?? { revenue: 0, count: 0 };
      const sessionsCompleted = sessionsByTrainer.get(trainer.id) ?? 0;
      const existingPayout = payoutByTrainer.get(trainer.id) ?? null;

      return computeTrainerMonthlyCommission({
        trainer,
        month,
        ptRevenueInPaise: assignAgg.revenue,
        ptPackagesCount: assignAgg.count,
        sessionsCompleted,
        existingPayout,
      });
    });

    const summary = entries.reduce(
      (acc, item) => {
        acc.totalPayableInPaise += item.totalPayableInPaise;
        acc.totalCommissionInPaise += item.commissionEarnedInPaise;
        acc.sessionsCompleted += item.sessionsCompleted;
        if (item.status === 'PAID') {
          acc.paidCount += 1;
          acc.paidPayableInPaise += item.totalPayableInPaise;
        } else {
          acc.pendingCount += 1;
          acc.pendingPayableInPaise += item.totalPayableInPaise;
          acc.pendingCommissionInPaise += item.commissionEarnedInPaise;
        }
        return acc;
      },
      {
        month,
        totalPayableInPaise: 0,
        totalCommissionInPaise: 0,
        pendingPayableInPaise: 0,
        pendingCommissionInPaise: 0,
        paidPayableInPaise: 0,
        pendingCount: 0,
        paidCount: 0,
        sessionsCompleted: 0,
      }
    );

    return { month, entries, summary };
  }

  async markTrainerPayoutPaid(
    trainerId: string,
    input: {
      month: string;
      paymentMethod: 'UPI' | 'BANK_TRANSFER' | 'CASH';
      notes?: string;
    },
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const trainer = await this.repo.findTrainerById(trainerId);
    if (!trainer) {
      throw new NotFoundError('Trainer not found');
    }
    this.assertScope(trainer.branchId, requester, tenant);

    const branchId = trainer.branchId ?? PRIMARY_BRANCH_ID;
    const { month, monthStart, monthEnd } = normalizeMonthKey(input.month);

    const { assignmentsInMonth, completedSessionsInMonth, existingPayout } =
      await this.repo.findSingleTrainerCommissionInputs(
        branchId,
        trainer.id,
        month,
        monthStart,
        monthEnd
      );

    if (existingPayout?.status === 'PAID') {
      throw new AppError(
        `Payout for month ${month} is already locked and marked PAID`,
        409,
        'DUPLICATE_PAYOUT'
      );
    }

    const ptRevenueInPaise = assignmentsInMonth.reduce(
      (sum, a) => sum + Math.trunc(a.packageFeeInPaise || 0),
      0
    );

    const calc = computeTrainerMonthlyCommission({
      trainer,
      month,
      ptRevenueInPaise,
      ptPackagesCount: assignmentsInMonth.length,
      sessionsCompleted: completedSessionsInMonth.length,
      existingPayout,
    });

    const payout = await this.repo.lockAndMarkPayoutPaidTx({
      branchId,
      trainerId: trainer.id,
      month,
      baseSalaryInPaise: calc.baseSalaryInPaise,
      sessionsCompleted: calc.sessionsCompleted,
      commissionEarnedInPaise: calc.commissionEarnedInPaise,
      totalPayableInPaise: calc.totalPayableInPaise,
      paymentMethod: input.paymentMethod,
      notes: input.notes?.trim() || null,
    });

    invalidateTenantCacheScopes(branchId, 'trainers', 'reports', 'dashboard');

    return {
      payout,
      trainerName: trainer.name,
      branchId,
    };
  }
}

export const trainerService = new TrainerService();
