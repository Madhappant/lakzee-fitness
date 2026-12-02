import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app, { prisma } from '../../src/app';
import { CACHE_KEYS, memoryCache } from '../../src/utils/cache';
import { generateAccessToken } from '../../src/utils/jwt';
import { InMemoryPrismaDatabase } from '../factories/in-memory-db.factory';
import { buildMemberPair, resetMemberFactorySequence } from '../factories/member.factory';
import { buildAdminUser, buildStaffUser, resetUserFactorySequence } from '../factories/user.factory';

describe('Attendance Pipeline Bug Reproducers & Regression Suite (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;
  let adminToken = '';
  let staffToken = '';
  let branch2AdminToken = '';
  let member1ProfileId = '';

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
    const staff = buildStaffUser('RECEPTIONIST', {
      id: 'att-staff-1',
      email: 'att.staff@lakzee.test',
      branchId: 'branch-primary-001',
    });
    const b2Admin = buildAdminUser({
      id: 'att-admin-b2',
      email: 'att.b2@lakzee.test',
      branchId: 'branch-secondary-002',
    });
    const m1 = buildMemberPair({
      branchId: 'branch-primary-001',
      memberId: '001',
      firstName: 'Aarav',
      lastName: 'One',
      qrCode: 'LAKZEE-QR-001',
      email: 'aarav.att@lakzee.test',
    });
    const m2 = buildMemberPair({
      branchId: 'branch-secondary-002',
      memberId: '001',
      firstName: 'Zara',
      lastName: 'Two',
      qrCode: 'LAKZEE-QR-B2-001',
      email: 'zara.att@lakzee.test',
    });
    member1ProfileId = m1.profile.id;

    db.reset({
      users: [admin, staff, b2Admin, m1.user, m2.user],
      memberProfiles: [m1.profile, m2.profile],
      plans: [
        {
          id: 'plan-att-1',
          branchId: 'branch-primary-001',
          name: 'Gold Monthly',
          description: null,
          price: 2000,
          durationDays: 30,
          gstPercentage: 0,
          isActive: true,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          updatedAt: new Date('2026-12-01T00:00:00Z'),
        },
      ],
      subscriptions: [
        {
          id: 'sub-att-1',
          branchId: 'branch-primary-001',
          memberId: member1ProfileId,
          planId: 'plan-att-1',
          startDate: new Date('2026-11-25T00:00:00Z'),
          endDate: new Date('2026-12-30T00:00:00Z'),
          status: 'ACTIVE',
          paymentStatus: 'PAID',
          paymentMethod: 'UPI',
          balanceAmount: 0,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          updatedAt: new Date('2026-12-01T00:00:00Z'),
        },
      ],
    });

    adminToken = generateAccessToken({ id: admin.id, role: admin.role, branchId: admin.branchId });
    staffToken = generateAccessToken({ id: staff.id, role: staff.role, branchId: staff.branchId });
    branch2AdminToken = generateAccessToken({
      id: b2Admin.id,
      role: b2Admin.role,
      branchId: b2Admin.branchId,
    });
  });

  it('supports POST /api/attendance/scan with QR token or URL payload, POST /api/attendance/manual with datalist label, and returns hydrated member for optimistic UI', async () => {
    // 1. Scan QR JSON/token via POST /api/attendance/scan
    const scanRes = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrToken: '  lakzee-qr-001  ' });

    expect(scanRes.status).toBe(201);
    expect(scanRes.body.data.member?.memberId).toBe('001');
    expect(scanRes.body.data.member?.user?.firstName).toBe('Aarav');

    // Check out cleanly
    const outRes = await request(app)
      .post('/api/attendance/checkout')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ lakzeeId: '001 - Aarav One' });
    expect(outRes.status).toBe(200);
    expect(outRes.body.data.checkOut).toBeTruthy();

    // 2. Manual datalist label "001 - Aarav One" via POST /api/attendance/manual after auto/manual check-out? Wait: checkout done, can scan again or use manual after checkout!
    // Wait: member checked out, so evaluateCheckInWindow allows a fresh check-in cleanly!
    const manualRes = await request(app)
      .post('/api/attendance/manual')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ lakzeeId: '001 - Aarav One' });

    expect(manualRes.status).toBe(201);
    expect(manualRes.body.data.member?.memberId).toBe('001');
  });

  it('serves cached GET /api/attendance/today, invalidates immediately on check-in/check-out, and blocks cross-branch QR scans with 403', async () => {
    // Seed check-in via API
    const ci = await request(app)
      .post('/api/attendance/checkin')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ lakzeeId: 'LAKZEE-QR-001' });
    expect(ci.status).toBe(201);

    const firstToday = await request(app)
      .get('/api/attendance/today')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(firstToday.status).toBe(200);
    expect(firstToday.body.data).toHaveLength(1);
    expect(firstToday.body.meta.cached).toBe(false);

    // Second GET hits fast memory cache cleanly
    const cachedToday = await request(app)
      .get('/api/attendance/today')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cachedToday.status).toBe(200);
    expect(cachedToday.body.meta.cached).toBe(true);

    // Check-out invalidates today's attendance cache immediately so updated checkOut time appears immediately
    const co = await request(app)
      .post('/api/attendance/checkout')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ lakzeeId: '001' });
    expect(co.status).toBe(200);

    const afterOutToday = await request(app)
      .get('/api/attendance/today')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterOutToday.status).toBe(200);
    expect(afterOutToday.body.meta.cached).toBe(false);
    expect(afterOutToday.body.data[0].checkOut).toBeTruthy();

    // Cross-branch QR scan must fail with 403
    const crossBranchScan = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${branch2AdminToken}`)
      .send({ qrToken: 'LAKZEE-QR-001' });
    expect(crossBranchScan.status).toBe(403);
    expect(memoryCache.get(`${CACHE_KEYS.DASHBOARD_STATS}:branch-primary-001`)).toBeNull();
  });
});
