import { PrismaClient } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError, BadRequestError } from '../utils/errors';
import { buildBranchWhere, PRIMARY_BRANCH_ID } from '../utils/tenant';

export interface TrainerEntity {
  id: string;
  branchId: string | null;
  userId: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  specializations: string[];
  certification: string | null;
  baseSalaryInPaise: number;
  commissionModel: string;
  commissionRate: number;
  sessionRateInPaise: number;
  status: string;
  joinedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class TrainerRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  async listTrainersWithSummary(
    branchId: string | null | undefined,
    monthStart: Date,
    monthEnd: Date
  ) {
    const branchFilter = buildBranchWhere(branchId);
    const [trainers, activeAssignments, monthSessions] = await Promise.all([
      this.db.trainer.findMany({
        where: branchFilter,
        orderBy: [{ status: 'asc' }, { name: 'asc' }],
      }),
      this.db.pTAssignment.findMany({
        where: {
          ...branchFilter,
          status: 'ACTIVE',
        },
        select: {
          id: true,
          trainerId: true,
          memberId: true,
          totalSessions: true,
          completedSessions: true,
          expiryDate: true,
          status: true,
        },
      }),
      this.db.pTSessionLog.findMany({
        where: {
          ...branchFilter,
          status: 'COMPLETED',
          sessionDate: { gte: monthStart, lt: monthEnd },
        },
        select: {
          id: true,
          trainerId: true,
        },
      }),
    ]);

    return { trainers, activeAssignments, monthSessions };
  }

  findTrainerById(id: string) {
    return this.db.trainer.findUnique({ where: { id } });
  }

  findTrainerByUserId(userId: string) {
    return this.db.trainer.findUnique({ where: { userId }, select: { id: true, branchId: true } });
  }

  findPaymentById(id: string) {
    return this.db.payment.findUnique({
      where: { id },
      select: { id: true, branchId: true, memberId: true },
    });
  }

  findUserById(userId: string) {
    return this.db.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, branchId: true, firstName: true, lastName: true },
    });
  }

  createTrainer(data: {
    branchId: string;
    userId: string | null;
    name: string;
    phone: string | null;
    email: string | null;
    specializations: string[];
    certification: string | null;
    baseSalaryInPaise: number;
    commissionModel: string;
    commissionRate: number;
    sessionRateInPaise: number;
    status: string;
    joinedAt: Date;
  }) {
    return this.db.trainer.create({ data });
  }

  updateTrainer(id: string, data: Record<string, any>) {
    return this.db.trainer.update({
      where: { id },
      data,
    });
  }

  findMemberProfileByAnyId(targetId: string) {
    return this.db.memberProfile.findFirst({
      where: {
        OR: [{ id: targetId }, { userId: targetId }],
      },
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
      },
    });
  }

  findTrainerAssignedMembers(trainerId: string, branchId?: string | null) {
    return this.db.pTAssignment.findMany({
      where: {
        trainerId,
        ...buildBranchWhere(branchId),
      },
      include: {
        member: {
          include: {
            user: {
              select: {
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
  }

  findTrainerSessions(trainerId: string, branchId?: string | null, limit: number = 60) {
    return this.db.pTSessionLog.findMany({
      where: {
        trainerId,
        ...buildBranchWhere(branchId),
      },
      include: {
        member: {
          include: {
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        assignment: {
          select: {
            id: true,
            packageTitle: true,
            totalSessions: true,
            completedSessions: true,
          },
        },
      },
      orderBy: [{ sessionDate: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
  }

  async createPtAssignmentTx(data: {
    branchId: string;
    memberProfileId: string;
    trainerId: string;
    trainerUserId?: string | null;
    packageTitle: string;
    totalSessions: number;
    packageFeeInPaise: number;
    startDate: Date;
    expiryDate: Date;
    paymentId?: string | null;
  }) {
    return this.db.$transaction(async (tx) => {
      const assignment = await tx.pTAssignment.create({
        data: {
          branchId: data.branchId,
          memberId: data.memberProfileId,
          trainerId: data.trainerId,
          packageTitle: data.packageTitle,
          totalSessions: data.totalSessions,
          completedSessions: 0,
          packageFeeInPaise: data.packageFeeInPaise,
          startDate: data.startDate,
          expiryDate: data.expiryDate,
          status: 'ACTIVE',
          paymentId: data.paymentId ?? null,
        },
      });

      if (data.trainerUserId) {
        await tx.memberProfile.update({
          where: { id: data.memberProfileId },
          data: { trainerId: data.trainerUserId },
        });
      }

      return assignment;
    });
  }

  async logPtSessionAtomicTx(params: {
    assignmentId: string;
    sessionDate: Date;
    durationMinutes: number;
    status: 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
    countNoShowAsUsed: boolean;
    notes: string | null;
    loggedBy: string | null;
    assertBranchScope: (branchId?: string | null) => void;
  }) {
    return this.db.$transaction(async (tx) => {
      const assignment = await tx.pTAssignment.findUnique({
        where: { id: params.assignmentId },
        include: {
          trainer: true,
          member: {
            include: {
              user: {
                select: { firstName: true, lastName: true },
              },
            },
          },
        },
      });

      if (!assignment) {
        throw new AppError('PT assignment not found', 404, 'NOT_FOUND');
      }

      const resolvedBranchId = assignment.branchId ?? PRIMARY_BRANCH_ID;
      params.assertBranchScope(resolvedBranchId);

      // Treat package as expired only once its expiry day has passed strictly
      const expiryCutoff = new Date(assignment.expiryDate);
      expiryCutoff.setHours(23, 59, 59, 999);
      if (assignment.status === 'EXPIRED' || expiryCutoff.getTime() < Date.now()) {
        if (assignment.status === 'ACTIVE') {
          await tx.pTAssignment.update({
            where: { id: assignment.id },
            data: { status: 'EXPIRED' },
          });
        }
        throw new BadRequestError(
          'Cannot log session: Personal Training package has expired',
          'PT_PACKAGE_EXPIRED'
        );
      }

      const consumesSession =
        params.status === 'COMPLETED' ||
        (params.status === 'NO_SHOW' && params.countNoShowAsUsed);

      let updatedAssignment: any = assignment;

      if (consumesSession) {
        if (
          assignment.status === 'COMPLETED' ||
          assignment.completedSessions >= assignment.totalSessions
        ) {
          throw new BadRequestError(
            'All sessions in this Personal Training package have already been completed',
            'PT_PACKAGE_COMPLETED'
          );
        }

        const nextCompleted = assignment.completedSessions + 1;
        const nextStatus =
          nextCompleted >= assignment.totalSessions ? 'COMPLETED' : 'ACTIVE';

        const guardResult = await tx.pTAssignment.updateMany({
          where: {
            id: assignment.id,
            completedSessions: { lt: assignment.totalSessions },
          },
          data: {
            completedSessions: nextCompleted,
            status: nextStatus,
          },
        });

        if (guardResult.count === 0) {
          throw new AppError(
            'PT package session limit already reached concurrently',
            409,
            'PT_PACKAGE_COMPLETED'
          );
        }

        updatedAssignment = await tx.pTAssignment.findUnique({
          where: { id: assignment.id },
        });
      }

      const session = await tx.pTSessionLog.create({
        data: {
          branchId: resolvedBranchId,
          assignmentId: assignment.id,
          trainerId: assignment.trainerId,
          memberId: assignment.memberId,
          sessionDate: params.sessionDate,
          durationMinutes: params.durationMinutes,
          status: params.status,
          notes: params.notes,
          loggedBy: params.loggedBy,
        },
      });

      const memberName = [assignment.member?.user?.firstName, assignment.member?.user?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();

      return {
        session,
        assignment: updatedAssignment,
        branchId: resolvedBranchId,
        trainerName: assignment.trainer?.name ?? 'Trainer',
        memberUserId: assignment.member?.userId ?? null,
        memberName: memberName || assignment.member?.memberId || 'Member',
      };
    });
  }

  async listBranchCommissionData(
    branchId: string | null | undefined,
    month: string,
    monthStart: Date,
    monthEnd: Date
  ) {
    const branchFilter = buildBranchWhere(branchId);

    const [trainers, assignmentsInMonth, completedSessionsInMonth, payoutsInMonth] =
      await Promise.all([
        this.db.trainer.findMany({
          where: branchFilter,
          orderBy: [{ status: 'asc' }, { name: 'asc' }],
        }),
        this.db.pTAssignment.findMany({
          where: {
            ...branchFilter,
            startDate: { gte: monthStart, lt: monthEnd },
          },
          select: {
            id: true,
            branchId: true,
            trainerId: true,
            packageFeeInPaise: true,
            startDate: true,
            status: true,
          },
        }),
        this.db.pTSessionLog.findMany({
          where: {
            ...branchFilter,
            status: 'COMPLETED',
            sessionDate: { gte: monthStart, lt: monthEnd },
          },
          select: {
            id: true,
            branchId: true,
            trainerId: true,
            sessionDate: true,
          },
        }),
        this.db.trainerPayout.findMany({
          where: {
            ...branchFilter,
            month,
          },
        }),
      ]);

    return {
      trainers,
      assignmentsInMonth,
      completedSessionsInMonth,
      payoutsInMonth,
    };
  }

  async findSingleTrainerCommissionInputs(
    branchId: string,
    trainerId: string,
    month: string,
    monthStart: Date,
    monthEnd: Date
  ) {
    const [assignmentsInMonth, completedSessionsInMonth, existingPayout] = await Promise.all([
      this.db.pTAssignment.findMany({
        where: {
          ...buildBranchWhere(branchId),
          trainerId,
          startDate: { gte: monthStart, lt: monthEnd },
        },
        select: {
          id: true,
          packageFeeInPaise: true,
        },
      }),
      this.db.pTSessionLog.findMany({
        where: {
          ...buildBranchWhere(branchId),
          trainerId,
          status: 'COMPLETED',
          sessionDate: { gte: monthStart, lt: monthEnd },
        },
        select: {
          id: true,
        },
      }),
      this.db.trainerPayout.findFirst({
        where: {
          ...buildBranchWhere(branchId),
          trainerId,
          month,
        },
      }),
    ]);

    return {
      assignmentsInMonth,
      completedSessionsInMonth,
      existingPayout,
    };
  }

  async lockAndMarkPayoutPaidTx(data: {
    branchId: string;
    trainerId: string;
    month: string;
    baseSalaryInPaise: number;
    sessionsCompleted: number;
    commissionEarnedInPaise: number;
    totalPayableInPaise: number;
    paymentMethod: 'UPI' | 'BANK_TRANSFER' | 'CASH';
    notes: string | null;
  }) {
    try {
      return await this.db.$transaction(async (tx) => {
        const existing = await tx.trainerPayout.findFirst({
          where: {
            ...buildBranchWhere(data.branchId),
            trainerId: data.trainerId,
            month: data.month,
          },
        });

        if (existing?.status === 'PAID') {
          throw new AppError(
            `Payout for month ${data.month} is already locked and marked PAID`,
            409,
            'DUPLICATE_PAYOUT'
          );
        }

        const paidAt = new Date();
        if (existing) {
          return tx.trainerPayout.update({
            where: { id: existing.id },
            data: {
              baseSalaryInPaise: data.baseSalaryInPaise,
              sessionsCompleted: data.sessionsCompleted,
              commissionEarnedInPaise: data.commissionEarnedInPaise,
              totalPayableInPaise: data.totalPayableInPaise,
              status: 'PAID',
              paidAt,
              paymentMethod: data.paymentMethod,
              notes: data.notes,
            },
          });
        }

        return tx.trainerPayout.create({
          data: {
            branchId: data.branchId,
            trainerId: data.trainerId,
            month: data.month,
            baseSalaryInPaise: data.baseSalaryInPaise,
            sessionsCompleted: data.sessionsCompleted,
            commissionEarnedInPaise: data.commissionEarnedInPaise,
            totalPayableInPaise: data.totalPayableInPaise,
            status: 'PAID',
            paidAt,
            paymentMethod: data.paymentMethod,
            notes: data.notes,
          },
        });
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new AppError(
          `Payout for month ${data.month} is already locked and marked PAID`,
          409,
          'DUPLICATE_PAYOUT'
        );
      }
      throw err;
    }
  }
}

export const trainerRepository = new TrainerRepository();
