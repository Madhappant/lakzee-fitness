import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app, { prisma } from '../../src/app';
import { auditService } from '../../src/services/audit.service';
import { memoryCache } from '../../src/utils/cache';
import { generateAccessToken } from '../../src/utils/jwt';
import { InMemoryPrismaDatabase } from '../factories/in-memory-db.factory';
import {
  buildMemberPair,
  createSequentialMemberRoster,
  resetMemberFactorySequence,
} from '../factories/member.factory';
import {
  buildAdminUser,
  buildStaffUser,
  resetUserFactorySequence,
} from '../factories/user.factory';

describe('Store / POS, Expenses & Net Monthly Profit Engine APIs (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;

  let adminToken = '';
  let branchAdminToken = '';
  let staffToken = '';
  let branch2AdminToken = '';
  let member1Token = '';

  let member1ProfileId = '';
  let plan1Id = '';

  const currentMonthKey = (() => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  })();

  const midMonthIso = `${currentMonthKey}-15T10:00:00.000Z`;

  beforeAll(() => {
    restoreDb = db.installOnto(prisma);
  });

  afterAll(() => {
    restoreDb?.();
  });

  beforeEach(() => {
    memoryCache.clear();
    resetUserFactorySequence();
    resetMemberFactorySequence();

    const admin = buildAdminUser({ branchId: 'branch-primary-001' });
    const branchAdmin = buildStaffUser('BRANCH_ADMIN', {
      id: 'branch-admin-pos-1',
      email: 'ba.pos@lakzee.test',
      branchId: 'branch-primary-001',
    });
    const staffUser = buildStaffUser('RECEPTIONIST', {
      id: 'staff-pos-1',
      email: 'frontdesk.pos@lakzee.test',
      branchId: 'branch-primary-001',
    });
    const branch2Admin = buildAdminUser({
      id: 'admin-branch-2-pos',
      email: 'admin.b2.pos@lakzee.test',
      branchId: 'branch-secondary-002',
    });

    const roster = createSequentialMemberRoster();
    const m1 = roster[0];
    member1ProfileId = m1.profile.id;

    const b2Member = buildMemberPair({
      branchId: 'branch-secondary-002',
      memberId: '001',
      firstName: 'Zara',
      lastName: 'Branch2',
      email: 'zara.b2.pos@lakzee.test',
    });

    plan1Id = 'plan-gold-pos';

    db.reset({
      branches: [
        {
          id: 'branch-primary-001',
          name: 'Lakzee Primary Studio',
          code: 'BR-001',
          location: 'Main Campus',
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'branch-secondary-002',
          name: 'Lakzee West Studio',
          code: 'BR-002',
          location: 'West Campus',
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      users: [admin, branchAdmin, staffUser, branch2Admin, ...roster.map((r) => r.user), b2Member.user],
      memberProfiles: [...roster.map((r) => r.profile), b2Member.profile],
      plans: [
        {
          id: plan1Id,
          branchId: 'branch-primary-001',
          name: 'Monthly Gold Pass',
          description: 'Full access',
          price: 4000,
          priceInPaise: 400_000,
          durationDays: 30,
          gstPercentage: 18,
          taxPercent: 18,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    });

    adminToken = generateAccessToken({ id: admin.id, role: admin.role, branchId: admin.branchId });
    branchAdminToken = generateAccessToken({
      id: branchAdmin.id,
      role: branchAdmin.role,
      branchId: branchAdmin.branchId,
    });
    staffToken = generateAccessToken({
      id: staffUser.id,
      role: staffUser.role,
      branchId: staffUser.branchId,
    });
    branch2AdminToken = generateAccessToken({
      id: branch2Admin.id,
      role: branch2Admin.role,
      branchId: branch2Admin.branchId,
    });
    member1Token = generateAccessToken({
      id: m1.user.id,
      role: m1.user.role,
      branchId: m1.user.branchId,
    });
  });

  it('creates, updates, restocks products, executes atomic POS checkout, and blocks insufficient stock', async () => {
    // Members cannot access Store / POS endpoints
    const memberDenied = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(memberDenied.status).toBe(403);

    // Staff cannot create product catalog SKUs (Admin/Branch Admin only)
    const staffCreateDenied = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        name: 'Forbidden Whey',
        category: 'Supplement',
        sku: 'FORBID-01',
        costPriceInPaise: 100_000,
        sellingPriceInPaise: 150_000,
        stockQty: 5,
      });
    expect(staffCreateDenied.status).toBe(403);

    // Branch Admin creates Whey Protein & Shaker Bottle
    const p1Res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${branchAdminToken}`)
      .send({
        name: 'Isolate Whey 1kg',
        category: 'Supplement',
        sku: 'whey-1kg',
        costPriceInPaise: 200_000,
        sellingPriceInPaise: 300_000,
        stockQty: 5,
        lowStockThreshold: 3,
      });
    expect(p1Res.status).toBe(201);
    expect(p1Res.body.data.sku).toBe('WHEY-1KG');

    // Duplicate SKU within same branch rejected with 409
    const dupRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Dup Whey',
        category: 'Supplement',
        sku: 'WHEY-1KG',
        costPriceInPaise: 200_000,
        sellingPriceInPaise: 300_000,
        stockQty: 2,
      });
    expect(dupRes.status).toBe(409);

    const p2Res = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Gym Shaker 700ml',
        category: 'Accessory',
        sku: 'SHK-700',
        costPriceInPaise: 20_000,
        sellingPriceInPaise: 45_000,
        stockQty: 1,
        lowStockThreshold: 2,
      });
    expect(p2Res.status).toBe(201);

    const wheyId = p1Res.body.data.id;
    const shakerId = p2Res.body.data.id;

    // Atomic rollback test: cart requests 2x Whey (available 5) + 3x Shaker (available 1) -> must reject 400 and leave Whey untouched at 5!
    const failCheckout = await request(app)
      .post('/api/pos/sales')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        items: [
          { productId: wheyId, qty: 2 },
          { productId: shakerId, qty: 3 },
        ],
        paymentMethod: 'UPI',
      });
    expect(failCheckout.status).toBe(400);
    expect(failCheckout.body.code).toBe('INSUFFICIENT_STOCK');

    // Confirm zero partial stock deduction happened
    const afterFailProducts = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(afterFailProducts.status).toBe(200);
    const wheyAfterFail = afterFailProducts.body.data.products.find((p: any) => p.id === wheyId);
    const shakerAfterFail = afterFailProducts.body.data.products.find((p: any) => p.id === shakerId);
    expect(wheyAfterFail.stockQty).toBe(5);
    expect(shakerAfterFail.stockQty).toBe(1);

    // Restock Shaker (+4 -> 5) and complete valid checkout
    const restockRes = await request(app)
      .patch(`/api/products/${shakerId}/restock`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qty: 4 });
    expect(restockRes.status).toBe(200);
    expect(restockRes.body.data.stockQty).toBe(5);

    const saleRes = await request(app)
      .post('/api/pos/sales')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        memberId: member1ProfileId,
        items: [
          { productId: wheyId, qty: 2 }, // 600,000 subtotal, 400,000 COGS
          { productId: shakerId, qty: 1 }, // 45,000 subtotal, 20,000 COGS
        ],
        discountInPaise: 45_000, // net 600,000
        paymentMethod: 'UPI',
      });
    expect(saleRes.status).toBe(201);
    expect(saleRes.body.data.invoiceNumber).toMatch(/^POS-BR001-\d{4}-0001$/);
    expect(saleRes.body.data.subtotalInPaise).toBe(645_000);
    expect(saleRes.body.data.discountInPaise).toBe(45_000);
    expect(saleRes.body.data.totalInPaise).toBe(600_000);
    expect(saleRes.body.data.totalCogsInPaise).toBe(420_000);

    // Sequential invoice number increments
    const sale2Res = await request(app)
      .post('/api/pos/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        customerName: 'Walk-in Guest',
        items: [{ productId: shakerId, qty: 1 }],
        paymentMethod: 'CASH',
      });
    expect(sale2Res.status).toBe(201);
    expect(sale2Res.body.data.invoiceNumber).toMatch(/^POS-BR001-\d{4}-0002$/);

    // Stock accurately decremented: Whey 5 -> 3, Shaker 5 -> 3
    const listAfterRes = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${adminToken}`);
    const wheyNow = listAfterRes.body.data.products.find((p: any) => p.id === wheyId);
    const shakerNow = listAfterRes.body.data.products.find((p: any) => p.id === shakerId);
    expect(wheyNow.stockQty).toBe(3);
    expect(shakerNow.stockQty).toBe(3);

    // List POS sales filtered by month & paymentMethod
    const salesListRes = await request(app)
      .get(`/api/pos/sales?month=${currentMonthKey}&paymentMethod=UPI`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(salesListRes.status).toBe(200);
    expect(salesListRes.body.data.sales).toHaveLength(1);
    expect(salesListRes.body.data.summary.revenueInPaise).toBe(600_000);

    await auditService.flush();
    expect(db.auditLogs.some((l) => l.action === 'POS_SALE_COMPLETED')).toBe(true);
    expect(db.auditLogs.some((l) => l.action === 'PRODUCT_RESTOCKED')).toBe(true);
  });

  it('upgrades Expenses with integer paise, recurring flag, category filters, and RBAC delete', async () => {
    const createRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: 'Studio Monthly Rent',
        category: 'Rent',
        amountInPaise: 500_000,
        expenseDate: midMonthIso,
        paymentMethod: 'BANK_TRANSFER',
        isRecurring: true,
        notes: 'December rent',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.amountInPaise).toBe(500_000);
    expect(createRes.body.data.amount).toBe(5000);
    expect(createRes.body.data.isRecurring).toBe(true);

    // Also accept legacy rupee amount + date payload seamlessly
    const legacyCreateRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: 'EB Power Bill',
        category: 'Electricity & Water',
        amount: 1250,
        date: midMonthIso,
        paymentMethod: 'UPI',
      });
    expect(legacyCreateRes.status).toBe(201);
    expect(legacyCreateRes.body.data.amountInPaise).toBe(125_000);

    // Filter by YYYY-MM and category
    const filteredRes = await request(app)
      .get(`/api/expenses?month=${currentMonthKey}&category=Rent`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data).toHaveLength(1);
    expect(filteredRes.body.data[0].title).toBe('Studio Monthly Rent');

    const rentId = createRes.body.data.id;

    // Receptionist/Staff cannot DELETE expenses
    const deleteDenied = await request(app)
      .delete(`/api/expenses/${rentId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(deleteDenied.status).toBe(403);

    // Branch Admin CAN delete expenses cleanly
    const deleteOk = await request(app)
      .delete(`/api/expenses/${rentId}`)
      .set('Authorization', `Bearer ${branchAdminToken}`);
    expect(deleteOk.status).toBe(200);
  });

  it('calculates real-time unified Net Monthly Profit without double counting and enforces branch isolation', async () => {
    // 1. Membership subscription (Rs 4,000 = 400,000 paise -> creates Subscription + Invoice + Payment)
    const subRes = await request(app)
      .post('/api/subscriptions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member1ProfileId,
        planId: plan1Id,
        startDate: midMonthIso,
        paymentStatus: 'PAID',
        paymentMethod: 'UPI',
      });
    expect(subRes.status).toBe(201);

    // 2. Trainer (Rs 15,000 base = 1,500,000 + 30% of 1,000,000 PT package = 300,000 -> 1,800,000 payout)
    const trainerRes = await request(app)
      .post('/api/trainers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Coach Vikram',
        baseSalaryInPaise: 1_500_000,
        commissionModel: 'PERCENTAGE_OF_PT',
        commissionRate: 30,
        joinedAt: midMonthIso,
      });
    expect(trainerRes.status).toBe(201);

    const ptRes = await request(app)
      .post(`/api/trainers/${trainerRes.body.data.id}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member1ProfileId,
        packageTitle: 'Transformation 12',
        totalSessions: 12,
        packageFeeInPaise: 1_000_000,
        startDate: midMonthIso,
        expiryDate: '2027-02-28T00:00:00.000Z',
      });
    expect(ptRes.status).toBe(201);

    // 3. POS Sale: 2x Whey (selling 300,000 = 600,000 revenue; cost 200,000 = 400,000 COGS)
    const wheyRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Gold Whey 2lb',
        category: 'Supplement',
        sku: 'WHEY-2LB',
        costPriceInPaise: 200_000,
        sellingPriceInPaise: 300_000,
        stockQty: 10,
      });
    expect(wheyRes.status).toBe(201);

    const posRes = await request(app)
      .post('/api/pos/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member1ProfileId,
        items: [{ productId: wheyRes.body.data.id, qty: 2 }],
        paymentMethod: 'CARD',
      });
    expect(posRes.status).toBe(201);

    // 4. Studio Expense: Rs 5,000 Rent (500,000 paise)
    const expRes = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Main Floor Rent',
        category: 'Rent',
        amountInPaise: 500_000,
        expenseDate: midMonthIso,
        paymentMethod: 'BANK_TRANSFER',
        isRecurring: true,
      });
    expect(expRes.status).toBe(201);

    // Verify P&L endpoint aggregates every stream cleanly
    const pnlRes = await request(app)
      .get(`/api/reports/profit-loss?month=${currentMonthKey}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pnlRes.status).toBe(200);

    const pnl = pnlRes.body.data;
    expect(pnl.month).toBe(currentMonthKey);
    // Membership: Rs 4,000 ONLY (not Rs 8,000!) -> verify zero Payment + Subscription double count!
    expect(pnl.incoming.membershipRevenueInPaise).toBe(400_000);
    expect(pnl.incoming.ptRevenueInPaise).toBe(1_000_000);
    expect(pnl.incoming.posSalesInPaise).toBe(600_000);
    expect(pnl.incoming.totalIncomingInPaise).toBe(2_000_000);

    expect(pnl.outgoing.operatingExpensesInPaise).toBe(500_000);
    expect(pnl.outgoing.trainerPayoutsInPaise).toBe(1_800_000);
    expect(pnl.outgoing.posCogsInPaise).toBe(400_000);
    expect(pnl.outgoing.totalOutgoingInPaise).toBe(2_700_000);

    // 2,000,000 - 2,700,000 = -700,000 (-Rs 7,000), margin = -35%
    expect(pnl.netProfitInPaise).toBe(-700_000);
    expect(pnl.profitMarginPercent).toBe(-35);
    expect(pnl.trend).toHaveLength(6);
    expect(pnl.expenseBreakdown).toEqual([
      { category: 'Rent', amountInPaise: 500_000, percentOfTotal: 100 },
    ]);

    // Staff / Receptionist cannot access executive P&L report (403)
    const staffPnlDenied = await request(app)
      .get(`/api/reports/profit-loss?month=${currentMonthKey}`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffPnlDenied.status).toBe(403);

    // Strict Multi-Branch Tenant Isolation checks:
    // Branch 2 Admin sees 0 incoming/outgoing in Branch 2 P&L (zero Branch 1 leakage)
    const b2PnlRes = await request(app)
      .get(`/api/reports/profit-loss?month=${currentMonthKey}`)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(b2PnlRes.status).toBe(200);
    expect(b2PnlRes.body.data.incoming.totalIncomingInPaise).toBe(0);
    expect(b2PnlRes.body.data.outgoing.totalOutgoingInPaise).toBe(0);

    // Branch 2 Admin blocked from updating/restocking/selling Branch 1 product or deleting Branch 1 expense
    const b2ProdEdit = await request(app)
      .patch(`/api/products/${wheyRes.body.data.id}/restock`)
      .set('Authorization', `Bearer ${branch2AdminToken}`)
      .send({ qty: 5 });
    expect(b2ProdEdit.status).toBe(403);

    const b2SaleAttempt = await request(app)
      .post('/api/pos/sales')
      .set('Authorization', `Bearer ${branch2AdminToken}`)
      .send({ items: [{ productId: wheyRes.body.data.id, qty: 1 }], paymentMethod: 'CASH' });
    expect(b2SaleAttempt.status).toBe(403);

    const b2ExpDelete = await request(app)
      .delete(`/api/expenses/${expRes.body.data.id}`)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(b2ExpDelete.status).toBe(403);
  });
});
