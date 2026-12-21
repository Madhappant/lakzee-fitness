/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError, BadRequestError, NotFoundError } from '../utils/errors';
import { buildBranchWhere, PRIMARY_BRANCH_ID } from '../utils/tenant';
import { computeInvoiceBreakdown, roundCurrency } from '../services/subscription-ledger.service';

export function computeExtendedExpiryDates(params: {
  latestSubscription: { status?: string | null; endDate: Date | string } | null;
  durationDays: number;
  now?: Date;
}): { previousExpiryDate: Date | null; newExpiryDate: Date; baseDateUsed: Date } {
  const now = params.now ? new Date(params.now) : new Date();
  const prevEnd = params.latestSubscription ? new Date(params.latestSubscription.endDate) : null;
  const isCurrentlyActive =
    Boolean(prevEnd) &&
    prevEnd!.getTime() > now.getTime() &&
    params.latestSubscription?.status !== 'CANCELLED';
  const baseDateUsed = isCurrentlyActive ? prevEnd! : now;
  const newExpiryDate = new Date(baseDateUsed.getTime() + params.durationDays * 86_400_000);
  return {
    previousExpiryDate: prevEnd,
    newExpiryDate,
    baseDateUsed,
  };
}

export class PaymentRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  findMemberByUserId(userId: string) {
    return this.db.memberProfile.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            branchId: true,
          },
        },
        branch: true,
      },
    });
  }

  async findMemberByIdentifier(identifier: string, branchId?: string | null) {
    const direct = await this.db.memberProfile.findUnique({
      where: { id: identifier },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            branchId: true,
          },
        },
        branch: true,
      },
    });
    if (direct) return direct;

    const byUserId = await this.db.memberProfile.findUnique({
      where: { userId: identifier },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            branchId: true,
          },
        },
        branch: true,
      },
    });
    if (byUserId) return byUserId;

    return this.db.memberProfile.findFirst({
      where: {
        memberId: identifier,
        ...buildBranchWhere(branchId),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            phone: true,
            branchId: true,
          },
        },
        branch: true,
      },
    });
  }

  findPlanById(planId: string) {
    return this.db.membershipPlan.findUnique({ where: { id: planId } });
  }

  listActivePlans(branchId?: string | null) {
    return this.db.membershipPlan.findMany({
      where: { isActive: true, ...buildBranchWhere(branchId) },
      orderBy: { price: 'asc' },
    });
  }

  findLatestMemberSubscription(memberProfileId: string) {
    return this.db.subscription.findFirst({
      where: { memberId: memberProfileId },
      orderBy: { endDate: 'desc' },
      include: { plan: true },
    });
  }

  findBranchById(branchId: string) {
    return this.db.branch.findUnique({ where: { id: branchId } });
  }

  findBranchSettings(branchId?: string | null) {
    return this.db.settings.findFirst({
      where: branchId ? buildBranchWhere(branchId) : undefined,
    });
  }

  findPaymentById(id: string) {
    return this.db.payment.findUnique({
      where: { id },
      include: {
        member: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                phone: true,
              },
            },
          },
        },
        plan: true,
        invoice: true,
        branch: true,
      },
    });
  }

  findPaymentByOrderId(razorpayOrderId: string) {
    return this.db.payment.findUnique({
      where: { razorpayOrderId },
      include: {
        member: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                phone: true,
              },
            },
          },
        },
        plan: true,
        invoice: true,
        branch: true,
      },
    });
  }

  createOrderRecord(data: {
    branchId: string;
    memberId: string;
    planId: string;
    amount: number;
    amountInPaise: number;
    currency: string;
    razorpayOrderId: string;
    notes?: string;
  }) {
    return this.db.payment.create({
      data: {
        branchId: data.branchId,
        memberId: data.memberId,
        planId: data.planId,
        amount: data.amount,
        amountInPaise: data.amountInPaise,
        currency: data.currency,
        method: 'upi',
        razorpayOrderId: data.razorpayOrderId,
        status: 'CREATED',
        notes: data.notes ?? null,
      },
    });
  }

  listPayments(filters: {
    branchId?: string | null;
    memberId?: string;
    status?: string;
    method?: string;
    limit?: number;
  }) {
    const where: Record<string, any> = {
      ...buildBranchWhere(filters.branchId),
    };
    if (filters.memberId) where.memberId = filters.memberId;
    if (filters.status && filters.status !== 'ALL') where.status = filters.status;
    if (filters.method && filters.method !== 'ALL') where.method = filters.method;

    return this.db.payment.findMany({
      where,
      take: filters.limit ?? 100,
      orderBy: { paymentDate: 'desc' },
      include: {
        member: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        plan: true,
        invoice: true,
        branch: true,
      },
    });
  }

  findPaymentByUtrNumber(utrNumber: string) {
    return this.db.payment.findUnique({
      where: { utrNumber },
      select: { id: true, status: true, utrNumber: true, memberId: true },
    });
  }

  createPendingUpiSubmission(data: {
    branchId: string;
    memberId: string;
    planId: string;
    amount: number;
    amountInPaise: number;
    utrNumber: string;
    upiAccountUsed: 'PRIMARY' | 'SECONDARY';
    submittedAt: Date;
    notes?: string | null;
  }) {
    return this.db.payment.create({
      data: {
        branchId: data.branchId,
        memberId: data.memberId,
        planId: data.planId,
        amount: data.amount,
        amountInPaise: data.amountInPaise,
        currency: 'INR',
        method: 'upi_direct',
        transactionId: data.utrNumber,
        utrNumber: data.utrNumber,
        upiAccountUsed: data.upiAccountUsed,
        status: 'PENDING_VERIFICATION',
        submittedAt: data.submittedAt,
        paymentDate: data.submittedAt,
        notes: data.notes ?? `Direct UPI QR (${data.upiAccountUsed}) UTR submitted`,
      },
      include: {
        member: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
          },
        },
        plan: true,
        invoice: true,
        branch: true,
      },
    });
  }

  async rejectUpiPaymentSubmission(params: {
    paymentId: string;
    verifiedByUserId: string;
    reason: string;
  }) {
    const existing = await this.findPaymentById(params.paymentId);
    if (!existing) {
      throw new NotFoundError('Payment submission not found');
    }
    if (existing.status === 'CAPTURED' || existing.status === 'COMPLETED') {
      throw new BadRequestError('Cannot reject an already approved payment', 'INVALID_PAYMENT_STATE');
    }
    if (existing.status !== 'PENDING_VERIFICATION') {
      throw new BadRequestError('Only pending UPI submissions can be rejected', 'INVALID_PAYMENT_STATE');
    }

    const reasonText = params.reason.trim().slice(0, 300);
    return this.db.payment.update({
      where: { id: existing.id },
      data: {
        status: 'FAILED',
        rejectionReason: reasonText,
        failureReason: reasonText,
        verifiedByUserId: params.verifiedByUserId,
        verifiedAt: new Date(),
      },
    });
  }

  async markPaymentFailed(params: {
    razorpayOrderId: string;
    razorpayPaymentId?: string | null;
    method?: string | null;
    failureReason?: string | null;
  }) {
    const existing = await this.findPaymentByOrderId(params.razorpayOrderId);
    if (!existing) return null;
    if (existing.status === 'CAPTURED' || existing.status === 'COMPLETED') {
      return existing;
    }

    return this.db.payment.update({
      where: { id: existing.id },
      data: {
        status: 'FAILED',
        ...(params.razorpayPaymentId ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
        ...(params.method ? { method: params.method } : {}),
        failureReason: params.failureReason?.slice(0, 300) || 'Payment failed at gateway',
      },
    });
  }

  /**
   * Executes strict idempotent capture + membership validity extension + GST invoice generation
   * inside a single atomic database transaction.
   */
  async capturePaymentAndExtendAtomic(input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature?: string | null;
    method: string;
    paidAt?: Date;
  }): Promise<{
    alreadyCaptured: boolean;
    payment: any;
    subscription: any | null;
    invoice: any | null;
  }> {
    const now = input.paidAt ?? new Date();

    try {
      return await this.db.$transaction(async (tx) => {
        const existing = await tx.payment.findUnique({
          where: { razorpayOrderId: input.razorpayOrderId },
          include: {
            member: {
              include: {
                user: {
                  select: { id: true, email: true, firstName: true, lastName: true, phone: true },
                },
              },
            },
            plan: true,
            invoice: true,
            branch: true,
          },
        });

        if (!existing) {
          throw new NotFoundError('Payment order not found');
        }

        if (existing.status === 'CAPTURED' || existing.status === 'COMPLETED') {
          return {
            alreadyCaptured: true,
            payment: existing,
            subscription: null,
            invoice: existing.invoice ?? null,
          };
        }

        const existingByPaymentId = await tx.payment.findUnique({
          where: { razorpayPaymentId: input.razorpayPaymentId },
          include: {
            member: {
              include: {
                user: {
                  select: { id: true, email: true, firstName: true, lastName: true, phone: true },
                },
              },
            },
            plan: true,
            invoice: true,
            branch: true,
          },
        });
        if (
          existingByPaymentId &&
          (existingByPaymentId.status === 'CAPTURED' || existingByPaymentId.status === 'COMPLETED')
        ) {
          return {
            alreadyCaptured: true,
            payment: existingByPaymentId,
            subscription: null,
            invoice: existingByPaymentId.invoice ?? null,
          };
        }

        if (!existing.memberId || !existing.planId || !existing.plan) {
          throw new NotFoundError('Payment order is missing member or plan reference');
        }

        return this.settlePaymentAndExtendInsideTx(tx, {
          existing,
          now,
          paymentMethodForUpdate: input.method.toLowerCase(),
          subscriptionPaymentMethod: input.method.toUpperCase(),
          transactionId: input.razorpayPaymentId,
          razorpayPaymentId: input.razorpayPaymentId,
          razorpaySignature: input.razorpaySignature ?? null,
        });
      });
    } catch (err: any) {
      // Handle rare concurrent P2002 race on unique razorpayPaymentId gracefully as idempotent hit
      if (err?.code === 'P2002') {
        const existing = await this.findPaymentByOrderId(input.razorpayOrderId);
        if (existing && (existing.status === 'CAPTURED' || existing.status === 'COMPLETED')) {
          return {
            alreadyCaptured: true,
            payment: existing,
            subscription: null,
            invoice: existing.invoice ?? null,
          };
        }
      }
      throw err;
    }
  }

  private async settlePaymentAndExtendInsideTx(
    tx: any,
    params: {
      existing: any;
      now: Date;
      paymentMethodForUpdate: string;
      subscriptionPaymentMethod: string;
      transactionId: string;
      razorpayPaymentId?: string | null;
      razorpaySignature?: string | null;
      verifiedByUserId?: string | null;
      verifiedAt?: Date | null;
    }
  ) {
    const { existing, now } = params;
    const resolvedBranchId = existing.branchId ?? existing.member?.branchId ?? PRIMARY_BRANCH_ID;
    const year = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(now);

    const [latestSub, branch] = await Promise.all([
      tx.subscription.findFirst({
        where: { memberId: existing.memberId },
        orderBy: { endDate: 'desc' },
      }),
      tx.branch.findUnique({ where: { id: resolvedBranchId } }),
    ]);

    const { previousExpiryDate, newExpiryDate } = computeExtendedExpiryDates({
      latestSubscription: latestSub,
      durationDays: existing.plan.durationDays,
      now,
    });

    // Generate sequential branch invoice number (e.g., INV-BR001-2026-0001)
    const branchToken = ((branch as any)?.code || 'BR001').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const prefix = `INV-${branchToken}-${year}-`;
    let nextSeq = 1;
    if (typeof tx.payment.findFirst === 'function') {
      const latestPayment = await tx.payment.findFirst({
        where: {
          branchId: resolvedBranchId,
          invoiceNumber: { startsWith: prefix },
        },
        orderBy: { invoiceNumber: 'desc' },
        select: { invoiceNumber: true },
      });
      const tail = latestPayment?.invoiceNumber?.slice(prefix.length) || '';
      const numMatch = tail.match(/^(\d+)/);
      if (numMatch) nextSeq = parseInt(numMatch[1], 10) + 1;
    } else {
      const priorCount = await tx.payment.count({
        where: {
          branchId: resolvedBranchId,
          invoiceNumber: { startsWith: prefix },
        },
      });
      nextSeq = priorCount + 1;
    }

    let invoiceNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;
    const [existingInvoiceSameNumber, existingPaymentSameNumber] = await Promise.all([
      tx.invoice.findUnique({ where: { invoiceNumber } }),
      typeof tx.payment.findUnique === 'function'
        ? tx.payment.findUnique({ where: { invoiceNumber }, select: { id: true } })
        : Promise.resolve(null),
    ]);
    if (existingInvoiceSameNumber || existingPaymentSameNumber) {
      invoiceNumber = `${prefix}${String(nextSeq + 1).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    }

    const totalInr = roundCurrency((existing.amountInPaise ?? Math.round(existing.amount * 100)) / 100);
    const taxRate = existing.plan.taxPercent ?? existing.plan.gstPercentage ?? 18.0;
    const breakdown = computeInvoiceBreakdown(totalInr, taxRate, 'PAID', 0);

    const subscription = await tx.subscription.create({
      data: {
        branchId: resolvedBranchId,
        memberId: existing.memberId,
        planId: existing.planId,
        startDate: now,
        endDate: newExpiryDate,
        status: 'ACTIVE',
        paymentStatus: 'PAID',
        paymentMethod: params.subscriptionPaymentMethod,
        balanceAmount: 0,
      },
      include: { plan: true },
    });

    const invoice = await tx.invoice.create({
      data: {
        branchId: resolvedBranchId,
        invoiceNumber,
        memberId: existing.memberId,
        subscriptionId: subscription.id,
        subtotal: breakdown.subtotal,
        gstAmount: breakdown.gstAmount,
        totalAmount: breakdown.totalAmount,
        status: 'COMPLETED',
      },
    });

    const receiptUrl = `/api/payments/${existing.id}/receipt`;
    const updatedPayment = await tx.payment.update({
      where: { id: existing.id },
      data: {
        branchId: resolvedBranchId,
        invoiceId: invoice.id,
        status: 'CAPTURED',
        method: params.paymentMethodForUpdate,
        transactionId: params.transactionId,
        ...(params.razorpayPaymentId !== undefined ? { razorpayPaymentId: params.razorpayPaymentId } : {}),
        ...(params.razorpaySignature !== undefined ? { razorpaySignature: params.razorpaySignature } : {}),
        ...(params.verifiedByUserId !== undefined ? { verifiedByUserId: params.verifiedByUserId } : {}),
        ...(params.verifiedAt !== undefined ? { verifiedAt: params.verifiedAt } : {}),
        invoiceNumber,
        receiptUrl,
        previousExpiryDate,
        newExpiryDate,
        paidAt: now,
        paymentDate: now,
        rejectionReason: null,
        failureReason: null,
      },
    });

    return {
      alreadyCaptured: false,
      payment: {
        ...updatedPayment,
        member: existing.member,
        plan: existing.plan,
        invoice,
        branch: existing.branch ?? branch,
      },
      subscription,
      invoice,
    };
  }

  /**
   * Atomically approves a PENDING_VERIFICATION UPI UTR claim, extending membership & issuing GST invoice.
   */
  async approveUpiPaymentAndExtendAtomic(input: {
    paymentId: string;
    verifiedByUserId: string;
    paidAt?: Date;
  }): Promise<{
    alreadyCaptured: boolean;
    payment: any;
    subscription: any | null;
    invoice: any | null;
  }> {
    const now = input.paidAt ?? new Date();
    return this.db.$transaction(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { id: input.paymentId },
        include: {
          member: {
            include: {
              user: {
                select: { id: true, email: true, firstName: true, lastName: true, phone: true },
              },
            },
          },
          plan: true,
          invoice: true,
          branch: true,
        },
      });

      if (!existing) {
        throw new NotFoundError('Payment submission not found');
      }
      if (existing.status === 'CAPTURED' || existing.status === 'COMPLETED') {
        return {
          alreadyCaptured: true,
          payment: existing,
          subscription: null,
          invoice: existing.invoice ?? null,
        };
      }
      if (existing.status !== 'PENDING_VERIFICATION') {
        throw new AppError(
          'Only pending UPI submissions can be approved',
          400,
          'INVALID_PAYMENT_STATE'
        );
      }
      if (!existing.memberId || !existing.planId || !existing.plan) {
        throw new NotFoundError('Payment submission is missing member or plan reference');
      }

      return this.settlePaymentAndExtendInsideTx(tx, {
        existing,
        now,
        paymentMethodForUpdate: 'upi_direct',
        subscriptionPaymentMethod: 'UPI',
        transactionId: existing.utrNumber || existing.transactionId || existing.id,
        verifiedByUserId: input.verifiedByUserId,
        verifiedAt: now,
      });
    });
  }
}

export const paymentRepository = new PaymentRepository();
