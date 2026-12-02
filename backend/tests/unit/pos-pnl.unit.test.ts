import { describe, expect, it } from 'vitest';
import type { ProductEntity } from '../../src/repositories/pos.repository';
import {
  computeMonthlyProfitLossReport,
  buildSixMonthWindow,
  normalizeExpenseCategoryLabel,
} from '../../src/services/analytics.service';
import {
  aggregateCartItems,
  computePosSaleCalculation,
  formatPosInvoiceNumber,
  normalizeSku,
} from '../../src/services/pos.service';

const baseProduct = (overrides: Partial<ProductEntity> = {}): ProductEntity => ({
  id: 'prod-1',
  branchId: 'branch-primary-001',
  name: 'Gold Standard Whey 2lb',
  category: 'Supplement',
  sku: 'WHEY-2LB',
  costPriceInPaise: 220_000, // Rs 2,200
  sellingPriceInPaise: 320_000, // Rs 3,200
  stockQty: 12,
  lowStockThreshold: 5,
  isActive: true,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  ...overrides,
});

describe('POS Calculation & Net Monthly Profit Engine (Unit)', () => {
  it('computes exact integer-paise subtotal, discount, net total, and COGS across cart items', () => {
    const p1 = baseProduct({
      id: 'prod-whey',
      name: 'Iso Whey 1kg',
      sku: 'WHEY-1KG',
      costPriceInPaise: 150_000,
      sellingPriceInPaise: 250_000,
      stockQty: 10,
    });
    const p2 = baseProduct({
      id: 'prod-shaker',
      name: 'Steel Shaker 700ml',
      category: 'Accessory',
      sku: 'SHK-700',
      costPriceInPaise: 25_000,
      sellingPriceInPaise: 50_000,
      stockQty: 8,
    });

    const merged = aggregateCartItems([
      { productId: 'prod-whey', qty: 1 },
      { productId: 'prod-shaker', qty: 2 },
      { productId: 'prod-whey', qty: 1 }, // Duplicate line merged to qty 2
    ]);

    expect(merged).toEqual([
      { productId: 'prod-whey', qty: 2 },
      { productId: 'prod-shaker', qty: 2 },
    ]);

    const calc = computePosSaleCalculation(
      merged,
      new Map([
        [p1.id, p1],
        [p2.id, p2],
      ]),
      25_000, // Rs 250 discount
      'branch-primary-001'
    );

    expect(calc.subtotalInPaise).toBe(2 * 250_000 + 2 * 50_000); // 600,000 paise (Rs 6,000)
    expect(calc.discountInPaise).toBe(25_000);
    expect(calc.totalInPaise).toBe(575_000); // Rs 5,750
    expect(calc.totalCogsInPaise).toBe(2 * 150_000 + 2 * 25_000); // 350,000 paise (Rs 3,500)
    expect(calc.lineItems).toHaveLength(2);
  });

  it('rejects checkout with INSUFFICIENT_STOCK, excessive discount, inactive SKU, or wrong branch', () => {
    const low = baseProduct({ id: 'prod-low', stockQty: 2 });
    const inactive = baseProduct({ id: 'prod-off', isActive: false, stockQty: 10 });
    const otherBranch = baseProduct({ id: 'prod-b2', branchId: 'branch-secondary-002', stockQty: 10 });
    const map = new Map([
      [low.id, low],
      [inactive.id, inactive],
      [otherBranch.id, otherBranch],
    ]);

    expect(() =>
      computePosSaleCalculation([{ productId: 'prod-low', qty: 3 }], map, 0, 'branch-primary-001')
    ).toThrow(/Insufficient stock/i);

    expect(() =>
      computePosSaleCalculation([{ productId: 'prod-low', qty: 1 }], map, 400_000, 'branch-primary-001')
    ).toThrow(/Discount cannot exceed sale subtotal/i);

    expect(() =>
      computePosSaleCalculation([{ productId: 'prod-off', qty: 1 }], map, 0, 'branch-primary-001')
    ).toThrow(/inactive/i);

    expect(() =>
      computePosSaleCalculation([{ productId: 'prod-b2', qty: 1 }], map, 0, 'branch-primary-001')
    ).toThrow(/another branch/i);

    expect(normalizeSku('  whey-iso-1kg ')).toBe('WHEY-ISO-1KG');
    expect(formatPosInvoiceNumber('BR-001', 2026, 7)).toBe('POS-BR001-2026-0007');
  });

  it('computes unified P&L without double counting Payments linked to Subscriptions', () => {
    const window = buildSixMonthWindow('2026-12', new Date('2026-12-10T00:00:00Z'));
    expect(window.buckets.map((b) => b.month)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);

    const report = computeMonthlyProfitLossReport({
      selectedMonth: window.selectedMonth,
      previousMonth: window.previousMonth,
      buckets: window.buckets,
      payments: [
        // Payment linked to sub-1 -> sub-1 MUST NOT be double counted
        {
          amount: 4000,
          amountInPaise: 400_000,
          paymentDate: new Date('2026-12-03T10:00:00Z'),
          invoice: { subscriptionId: 'sub-1' },
        },
        // Previous month payment (2026-11)
        {
          amount: 5000,
          amountInPaise: 500_000,
          paymentDate: new Date('2026-11-12T10:00:00Z'),
          invoice: null,
        },
      ],
      subscriptions: [
        // Linked to above Payment -> must be skipped
        {
          id: 'sub-1',
          startDate: new Date('2026-12-03T10:00:00Z'),
          paymentStatus: 'PAID',
          balanceAmount: 0,
          plan: { price: 4000, priceInPaise: 400_000 },
        },
        // Standalone PAID subscription without Payment row -> MUST be included (Rs 2,500)
        {
          id: 'sub-2',
          startDate: new Date('2026-12-05T10:00:00Z'),
          paymentStatus: 'PAID',
          balanceAmount: 0,
          plan: { price: 2500, priceInPaise: 250_000 },
        },
      ],
      ptAssignments: [
        {
          trainerId: 'tr-1',
          packageFeeInPaise: 1_000_000, // Rs 10,000 PT package
          startDate: new Date('2026-12-04T00:00:00Z'),
        },
      ],
      posSales: [
        {
          totalInPaise: 600_000, // Rs 6,000 POS sales
          totalCogsInPaise: 350_000, // Rs 3,500 COGS
          soldAt: new Date('2026-12-06T00:00:00Z'),
        },
      ],
      expenses: [
        {
          category: 'RENT',
          amount: 8000,
          amountInPaise: 800_000,
          date: new Date('2026-12-01T00:00:00Z'),
        },
        {
          category: 'Electricity & Water',
          amount: 1500,
          amountInPaise: 150_000,
          date: new Date('2026-12-02T00:00:00Z'),
        },
        {
          category: 'Other',
          amount: 2000,
          amountInPaise: 200_000,
          date: new Date('2026-11-08T00:00:00Z'),
        },
      ],
      trainers: [
        {
          id: 'tr-1',
          branchId: 'branch-primary-001',
          name: 'Coach Arjun',
          commissionModel: 'PERCENTAGE_OF_PT',
          commissionRate: 30, // 30% of 1,000,000 = 300,000
          sessionRateInPaise: 0,
          baseSalaryInPaise: 500_000, // Rs 5,000 base
          status: 'ACTIVE',
          joinedAt: new Date('2026-11-01T00:00:00Z'),
        },
      ],
      completedPtSessions: [],
      trainerPayouts: [
        // November locked PAID payout snapshot (Rs 6,000 = 600,000)
        {
          id: 'tp-nov',
          trainerId: 'tr-1',
          month: '2026-11',
          baseSalaryInPaise: 500_000,
          sessionsCompleted: 10,
          commissionEarnedInPaise: 100_000,
          totalPayableInPaise: 600_000,
          status: 'PAID',
        },
      ],
    });

    // December incoming: 400k + 250k memberships (650k) + 1,000k PT + 600k POS = 2,250,000
    expect(report.incoming.membershipRevenueInPaise).toBe(650_000);
    expect(report.incoming.ptRevenueInPaise).toBe(1_000_000);
    expect(report.incoming.posSalesInPaise).toBe(600_000);
    expect(report.incoming.totalIncomingInPaise).toBe(2_250_000);

    // December outgoing: 950k OpEx + (500k base + 300k commission = 800k trainer payout) + 350k COGS = 2,100,000
    expect(report.outgoing.operatingExpensesInPaise).toBe(950_000);
    expect(report.outgoing.trainerPayoutsInPaise).toBe(800_000);
    expect(report.outgoing.posCogsInPaise).toBe(350_000);
    expect(report.outgoing.totalOutgoingInPaise).toBe(2_100_000);

    // December net profit = 2,250,000 - 2,100,000 = 150,000 paise (Rs 1,500), margin = 6.7%
    expect(report.netProfitInPaise).toBe(150_000);
    expect(report.profitMarginPercent).toBe(6.7);

    // November: incoming 500k, outgoing 200k expense + 600k payout = 800k => net loss -300,000
    expect(report.comparison.previousNetProfitInPaise).toBe(-300_000);
    expect(report.comparison.netProfitDeltaInPaise).toBe(450_000);
    expect(report.trend).toHaveLength(6);

    // Normalized expense category breakdown sorted desc
    expect(report.expenseBreakdown[0]).toEqual({
      category: 'Rent',
      amountInPaise: 800_000,
      percentOfTotal: 84.2,
    });
    expect(normalizeExpenseCategoryLabel('MAINTENANCE')).toBe('Equipment Maintenance');
    expect(normalizeExpenseCategoryLabel('WATER')).toBe('Electricity & Water');
  });

  it('returns 0% profit margin cleanly when incoming revenue is zero', () => {
    const window = buildSixMonthWindow('2026-12');
    const report = computeMonthlyProfitLossReport({
      selectedMonth: window.selectedMonth,
      previousMonth: window.previousMonth,
      buckets: window.buckets,
      payments: [],
      subscriptions: [],
      ptAssignments: [],
      posSales: [],
      expenses: [
        {
          category: 'Rent',
          amount: 1000,
          amountInPaise: 100_000,
          date: new Date('2026-12-02T00:00:00Z'),
        },
      ],
      trainers: [],
      completedPtSessions: [],
      trainerPayouts: [],
    });

    expect(report.incoming.totalIncomingInPaise).toBe(0);
    expect(report.outgoing.totalOutgoingInPaise).toBe(100_000);
    expect(report.netProfitInPaise).toBe(-100_000);
    expect(report.profitMarginPercent).toBe(0);
  });
});
