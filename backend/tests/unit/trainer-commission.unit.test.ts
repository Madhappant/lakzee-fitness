import { describe, expect, it } from 'vitest';
import {
  computeAssignmentRemainingAndStatus,
  computeTrainerMonthlyCommission,
  normalizeMonthKey,
} from '../../src/services/trainer.service';

describe('Trainer FinOps Commission Engine & PT Remaining Calculations (Unit)', () => {
  it('computes PERCENTAGE_OF_PT commission strictly in integer paise', () => {
    const res = computeTrainerMonthlyCommission({
      trainer: {
        id: 'tr-1',
        branchId: 'branch-primary-001',
        name: 'Coach Arjun',
        commissionModel: 'PERCENTAGE_OF_PT',
        commissionRate: 30, // 30%
        sessionRateInPaise: 0,
        baseSalaryInPaise: 1_500_000, // Rs 15,000
        status: 'ACTIVE',
      },
      month: '2026-12',
      ptRevenueInPaise: 2_500_000, // Rs 25,000 PT revenue
      ptPackagesCount: 2,
      sessionsCompleted: 18,
    });

    expect(res.baseSalaryInPaise).toBe(1_500_000);
    expect(res.commissionEarnedInPaise).toBe(750_000); // 30% of 2,500,000
    expect(res.totalPayableInPaise).toBe(2_250_000); // Rs 22,500.00
    expect(res.status).toBe('PENDING');
  });

  it('computes FLAT_PER_SESSION commission accurately from completed sessions', () => {
    const res = computeTrainerMonthlyCommission({
      trainer: {
        id: 'tr-2',
        branchId: 'branch-primary-001',
        name: 'Coach Meera',
        commissionModel: 'FLAT_PER_SESSION',
        commissionRate: 45_000, // Rs 450 per completed session
        sessionRateInPaise: 0,
        baseSalaryInPaise: 1_000_000, // Rs 10,000
        status: 'ACTIVE',
      },
      month: '2026-12',
      ptRevenueInPaise: 1_800_000,
      ptPackagesCount: 1,
      sessionsCompleted: 14,
    });

    expect(res.commissionEarnedInPaise).toBe(630_000); // 14 * 45,000
    expect(res.totalPayableInPaise).toBe(1_630_000); // Rs 16,300.00
  });

  it('computes HYBRID commission (PT package percentage + per-session bonus) in integer paise', () => {
    const res = computeTrainerMonthlyCommission({
      trainer: {
        id: 'tr-3',
        branchId: 'branch-primary-001',
        name: 'Coach Vikram',
        commissionModel: 'HYBRID',
        commissionRate: 20, // 20% of PT revenue
        sessionRateInPaise: 15_000, // Rs 150 per completed session
        baseSalaryInPaise: 2_000_000, // Rs 20,000
        status: 'ACTIVE',
      },
      month: '2026-12',
      ptRevenueInPaise: 3_000_000, // Rs 30,000
      ptPackagesCount: 3,
      sessionsCompleted: 12,
    });

    // 20% of 3,000,000 = 600,000 + 12 * 15,000 (180,000) = 780,000 paise commission
    expect(res.commissionEarnedInPaise).toBe(780_000);
    expect(res.totalPayableInPaise).toBe(2_780_000);
  });

  it('preserves locked PAID ledger figures instead of drifting retroactively', () => {
    const res = computeTrainerMonthlyCommission({
      trainer: {
        id: 'tr-1',
        branchId: 'branch-primary-001',
        name: 'Coach Arjun',
        commissionModel: 'PERCENTAGE_OF_PT',
        commissionRate: 50, // Edited later
        sessionRateInPaise: 0,
        baseSalaryInPaise: 3_000_000, // Edited later
        status: 'ACTIVE',
      },
      month: '2026-11',
      ptRevenueInPaise: 5_000_000,
      ptPackagesCount: 4,
      sessionsCompleted: 20,
      existingPayout: {
        id: 'payout-locked-1',
        baseSalaryInPaise: 1_500_000,
        sessionsCompleted: 15,
        commissionEarnedInPaise: 700_000,
        totalPayableInPaise: 2_200_000,
        status: 'PAID',
        paidAt: new Date('2026-12-01T08:00:00Z'),
        paymentMethod: 'UPI',
      },
    });

    expect(res.status).toBe('PAID');
    expect(res.baseSalaryInPaise).toBe(1_500_000);
    expect(res.commissionEarnedInPaise).toBe(700_000);
    expect(res.totalPayableInPaise).toBe(2_200_000);
    expect(res.paymentMethod).toBe('UPI');
  });

  it('flags low remaining sessions (<= 3 left), completed status, and expired status cleanly', () => {
    const future = new Date(Date.now() + 15 * 86_400_000);
    const past = new Date(Date.now() - 5 * 86_400_000);

    expect(
      computeAssignmentRemainingAndStatus({
        totalSessions: 12,
        completedSessions: 9,
        expiryDate: future,
        status: 'ACTIVE',
      })
    ).toEqual({
      remainingSessions: 3,
      effectiveStatus: 'ACTIVE',
      isLowSessions: true,
    });

    expect(
      computeAssignmentRemainingAndStatus({
        totalSessions: 12,
        completedSessions: 8,
        expiryDate: future,
        status: 'ACTIVE',
      })
    ).toEqual({
      remainingSessions: 4,
      effectiveStatus: 'ACTIVE',
      isLowSessions: false,
    });

    expect(
      computeAssignmentRemainingAndStatus({
        totalSessions: 10,
        completedSessions: 10,
        expiryDate: future,
        status: 'COMPLETED',
      })
    ).toEqual({
      remainingSessions: 0,
      effectiveStatus: 'COMPLETED',
      isLowSessions: false,
    });

    expect(
      computeAssignmentRemainingAndStatus({
        totalSessions: 10,
        completedSessions: 4,
        expiryDate: past,
        status: 'ACTIVE',
      })
    ).toEqual({
      remainingSessions: 6,
      effectiveStatus: 'EXPIRED',
      isLowSessions: false,
    });

    const m = normalizeMonthKey('2026-02');
    expect(m.month).toBe('2026-02');
    expect(m.monthStart.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(m.monthEnd.toISOString()).toBe('2026-03-01T00:00:00.000Z');
  });
});
