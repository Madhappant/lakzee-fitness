import '../setup';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from '../../src/services/billing.service';
import { NotificationService } from '../../src/services/notification.service';
import { DryRunWhatsAppAdapter } from '../../src/services/notifications/whatsapp.adapter';
import { PRIMARY_BRANCH_ID } from '../../src/utils/tenant';

describe('Billing Ledger & Reminder Retry Regressions (Unit)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('populates memberId, planId, invoiceNumber, and status recomputation on subscription balance settlement', async () => {
    const startPast = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const futureEnd = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);

    const mockRepo = {
      findSubscriptionWithLedger: vi.fn().mockResolvedValue({
        id: 'sub-1',
        branchId: PRIMARY_BRANCH_ID,
        memberId: 'mp-1',
        planId: 'plan-1',
        startDate: startPast,
        endDate: futureEnd,
        status: 'ACTIVE',
        paymentStatus: 'PENDING',
        paymentMethod: 'UPI',
        balanceAmount: 1500,
        plan: {
          id: 'plan-1',
          name: 'Pro 30D',
          price: 2500,
          durationDays: 30,
        },
        member: {
          id: 'mp-1',
          branchId: PRIMARY_BRANCH_ID,
        },
        invoice: {
          id: 'inv-1',
          invoiceNumber: 'INV-BR001-2026-0042',
          taxRate: 18,
          subtotal: 2118.64,
          taxAmount: 381.36,
          totalAmount: 2500,
          status: 'PENDING',
          payments: [{ amount: 1000 }],
        },
      }),
      findPlanById: vi.fn().mockResolvedValue({
        id: 'plan-2',
        branchId: PRIMARY_BRANCH_ID,
        name: 'Annual Pro',
        price: 12000,
        durationDays: 365,
      }),
      updateSubscriptionLedgerTransaction: vi.fn().mockImplementation(async (input) => ({
        id: input.id,
        branchId: input.branchId,
        status: input.dataToUpdate.status,
        paymentStatus: input.dataToUpdate.paymentStatus,
        balanceAmount: input.dataToUpdate.balanceAmount,
        endDate: input.dataToUpdate.endDate,
      })),
    };

    const billingService = new BillingService(mockRepo as never);
    const tenant = {
      branchId: PRIMARY_BRANCH_ID,
      isSuperAdmin: false,
      userId: 'admin-1',
      role: 'ADMIN' as const,
    };

    // Case 1: Settle pending balance from 1500 down to 0
    await billingService.updateSubscription(
      'sub-1',
      {
        paymentStatus: 'PAID',
        paymentMethod: 'UPI',
        balanceAmount: 0,
      },
      tenant
    );

    expect(mockRepo.updateSubscriptionLedgerTransaction).toHaveBeenCalledTimes(1);
    const settleCall = mockRepo.updateSubscriptionLedgerTransaction.mock.calls[0]?.[0];
    expect(settleCall).toEqual(
      expect.objectContaining({
        id: 'sub-1',
        branchId: PRIMARY_BRANCH_ID,
        memberId: 'mp-1',
        planId: 'plan-1',
        invoiceNumber: 'INV-BR001-2026-0042',
        incrementalPayment: expect.objectContaining({
          amount: 1500,
          method: 'UPI',
          invoiceNumber: 'INV-BR001-2026-0042-P2',
        }),
      })
    );
    expect(settleCall.newExpiryDate).toBeInstanceOf(Date);
    expect(settleCall.dataToUpdate.balanceAmount).toBe(0);

    // Case 2: Backdate startDate so recomputed endDate is in the past -> status must recompute to EXPIRED
    const farPastStart = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const resPast = await billingService.updateSubscription(
      'sub-1',
      {
        startDate: farPastStart,
      },
      tenant
    );

    expect(resPast.status).toBe('EXPIRED');
  });

  it('resolves the actual subscription planName instead of hardcoding Membership Plan on failed log retry', async () => {
    const cycleExpiryDate = new Date('2026-12-10T00:00:00.000Z');
    const sendTemplateSpy = vi.spyOn(DryRunWhatsAppAdapter.prototype, 'sendTemplateReminder');

    const mockRepo = {
      findNotificationLogById: vi.fn().mockResolvedValue({
        id: 'log-retry-1',
        branchId: PRIMARY_BRANCH_ID,
        memberId: 'mp-1',
        channel: 'WHATSAPP',
        milestone: 'T_MINUS_3',
        cycleExpiryDate,
        status: 'FAILED',
        branch: {
          id: PRIMARY_BRANCH_ID,
          name: 'Lakzee Main',
          code: 'BR001',
        },
        member: {
          id: 'mp-1',
          memberId: '001',
          optOutReminders: false,
          user: {
            id: 'u-1',
            firstName: 'Aarav',
            lastName: 'Sharma',
            email: 'aarav@lakzee.test',
            phone: '+919876543210',
            branchId: PRIMARY_BRANCH_ID,
          },
          subscriptions: [
            {
              id: 'sub-1',
              endDate: cycleExpiryDate,
              plan: {
                id: 'plan-annual',
                name: 'Annual Pro',
              },
            },
          ],
        },
      }),
      findBranchSettings: vi.fn().mockResolvedValue({
        whatsappEnabled: true,
        emailEnabled: true,
        dryRunMode: true,
        quietHoursStart: null,
        quietHoursEnd: null,
      }),
      findExistingDelivery: vi.fn().mockResolvedValue({
        id: 'log-retry-1',
        status: 'FAILED',
        attemptCount: 1,
      }),
      updateNotificationLog: vi.fn().mockResolvedValue({
        id: 'log-retry-1',
        status: 'SENT',
      }),
      createNotificationLog: vi.fn().mockResolvedValue({
        id: 'log-retry-1',
        status: 'SENT',
      }),
    };

    const notifService = new NotificationService(mockRepo as never);
    const result = await notifService.retryFailedLog({
      logId: 'log-retry-1',
      dryRun: true,
      tenant: {
        branchId: PRIMARY_BRANCH_ID,
        isSuperAdmin: false,
        userId: 'admin-1',
        role: 'ADMIN' as const,
      },
    });

    expect(result.status).toBe('SENT');
    expect(sendTemplateSpy).toHaveBeenCalledTimes(1);
    expect(sendTemplateSpy.mock.calls[0]?.[0].planName).toBe('Annual Pro');
  });
});
