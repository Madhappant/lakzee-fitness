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

describe('Trainer Management, Atomic PT Sessions & Commission Engine APIs (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;

  let adminToken = '';
  let branchAdminToken = '';
  let trainerToken = '';
  let branch2AdminToken = '';
  let member1Token = '';

  let member1UserId = '';
  let member1ProfileId = '';
  let member2UserId = '';
  let branch2MemberProfileId = '';

  const currentMonthKey = (() => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  })();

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
      id: 'branch-admin-pt-1',
      email: 'ba.pt@lakzee.test',
      branchId: 'branch-primary-001',
    });
    const trainerUser = buildStaffUser('TRAINER', { branchId: 'branch-primary-001' });
    const branch2Admin = buildAdminUser({
      id: 'admin-branch-2-pt',
      email: 'admin.b2.pt@lakzee.test',
      branchId: 'branch-secondary-002',
    });

    const roster = createSequentialMemberRoster();
    const branch2Member = buildMemberPair({
      userId: 'user-branch2-pt-001',
      profileId: 'profile-branch2-pt-001',
      branchId: 'branch-secondary-002',
      memberId: '001',
      email: 'm.b2.pt@lakzee.test',
    });

    db.reset({
      branches: [
        {
          id: 'branch-primary-001',
          name: 'Lakzee Primary',
          code: 'BR-001',
          location: 'Chennai',
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'branch-secondary-002',
          name: 'Anna Nagar',
          code: 'BR-002',
          location: 'Chennai West',
          status: 'ACTIVE',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      users: [admin, branchAdmin, trainerUser, branch2Admin, ...roster.map((r) => r.user), branch2Member.user],
      memberProfiles: [...roster.map((r) => r.profile), branch2Member.profile],
    });

    member1UserId = roster[0].user.id;
    member1ProfileId = roster[0].profile.id;
    member2UserId = roster[1].user.id;
    branch2MemberProfileId = branch2Member.profile.id;

    adminToken = generateAccessToken({ id: admin.id, role: 'ADMIN', branchId: 'branch-primary-001' });
    branchAdminToken = generateAccessToken({
      id: branchAdmin.id,
      role: 'BRANCH_ADMIN',
      branchId: 'branch-primary-001',
    });
    trainerToken = generateAccessToken({
      id: trainerUser.id,
      role: 'TRAINER',
      branchId: 'branch-primary-001',
    });
    branch2AdminToken = generateAccessToken({
      id: branch2Admin.id,
      role: 'ADMIN',
      branchId: 'branch-secondary-002',
    });
    member1Token = generateAccessToken({
      id: roster[0].user.id,
      role: 'MEMBER',
      branchId: 'branch-primary-001',
    });
  });

  it('assigns a 10-session PT package, atomically increments sessions, auto-completes on session 10, blocks session 11 & expired packages, and updates Member roster', async () => {
    const ip = '198.51.100.91';

    // Non-admin blocked from creating trainer
    const memberCreateAttempt = await request(app)
      .post('/api/trainers')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        name: 'Rogue Trainer',
        commissionModel: 'PERCENTAGE_OF_PT',
        commissionRate: 25,
      });
    expect(memberCreateAttempt.status).toBe(403);

    // Admin creates active trainer
    const createRes = await request(app)
      .post('/api/trainers')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Coach Vikram Rao',
        phone: '+919876543210',
        email: 'vikram.coach@lakzee.fit',
        specializations: ['Strength', 'Hypertrophy'],
        certification: 'NSCA-CSCS',
        baseSalaryInPaise: 1_500_000,
        commissionModel: 'PERCENTAGE_OF_PT',
        commissionRate: 30,
      });
    expect(createRes.status).toBe(201);
    const trainerId = createRes.body.data.id;

    // Assign member1 to Coach Vikram with a 10-session package (Rs 12,000 = 1,200,000 paise)
    const expiryIso = new Date(Date.now() + 45 * 86_400_000).toISOString();
    const assignRes = await request(app)
      .post(`/api/trainers/${trainerId}/assign`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member1UserId,
        packageTitle: '10-Session Strength Transformation',
        totalSessions: 10,
        packageFeeInPaise: 1_200_000,
        expiryDate: expiryIso,
      });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.data.id;
    expect(assignRes.body.data.completedSessions).toBe(0);
    expect(assignRes.body.data.remainingSessions).toBe(10);

    // CANCELLED session does NOT decrement sessions remaining
    const cancelledRes = await request(app)
      .post('/api/pt-sessions')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        assignmentId,
        status: 'CANCELLED',
        notes: 'Member rescheduled due to travel',
      });
    expect(cancelledRes.status).toBe(201);
    expect(cancelledRes.body.data.assignment.completedSessions).toBe(0);
    expect(cancelledRes.body.data.assignment.status).toBe('ACTIVE');

    // Log 9 completed sessions -> session 8 & 9 trigger isLowSessions <= 3
    for (let i = 1; i <= 9; i++) {
      const logRes = await request(app)
        .post('/api/pt-sessions')
        .set('X-Forwarded-For', ip)
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({
          assignmentId,
          durationMinutes: 60,
          status: 'COMPLETED',
          notes: `Workout session #${i}`,
        });
      expect(logRes.status).toBe(201);
      expect(logRes.body.data.assignment.completedSessions).toBe(i);
      expect(logRes.body.data.assignment.remainingSessions).toBe(10 - i);
      expect(logRes.body.data.assignment.status).toBe('ACTIVE');
      expect(logRes.body.data.assignment.isLowSessions).toBe(10 - i <= 3);
    }

    // Verify GET /api/members immediately reflects active assigned trainer & 1 session left
    const membersListRes = await request(app)
      .get('/api/members')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(membersListRes.status).toBe(200);
    const aaravRow = membersListRes.body.data.find((m: any) => m.id === member1UserId);
    expect(aaravRow.memberProfile.ptAssignments).toHaveLength(1);
    expect(aaravRow.memberProfile.ptAssignments[0].trainer.name).toBe('Coach Vikram Rao');
    expect(aaravRow.memberProfile.ptAssignments[0].completedSessions).toBe(9);
    expect(aaravRow.memberProfile.ptAssignments[0].totalSessions).toBe(10);

    // Log final session 10 -> assignment automatically becomes COMPLETED
    const session10Res = await request(app)
      .post('/api/pt-sessions')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        assignmentId,
        durationMinutes: 60,
        status: 'COMPLETED',
        notes: 'Final PR assessment session #10',
      });
    expect(session10Res.status).toBe(201);
    expect(session10Res.body.data.assignment.completedSessions).toBe(10);
    expect(session10Res.body.data.assignment.remainingSessions).toBe(0);
    expect(session10Res.body.data.assignment.status).toBe('COMPLETED');

    // Attempt 11th session -> blocked with 400 PT_PACKAGE_COMPLETED
    const session11Res = await request(app)
      .post('/api/pt-sessions')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        assignmentId,
        status: 'COMPLETED',
      });
    expect(session11Res.status).toBe(400);
    expect(session11Res.body.code).toBe('PT_PACKAGE_COMPLETED');

    // Expired package test -> assign past-expiry package, try logging session -> 400 PT_PACKAGE_EXPIRED
    const expiredAssignRes = await request(app)
      .post(`/api/trainers/${trainerId}/assign`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member2UserId,
        packageTitle: 'Expired Mobility Pack',
        totalSessions: 5,
        packageFeeInPaise: 500_000,
        startDate: new Date(Date.now() - 35 * 86_400_000).toISOString(),
        expiryDate: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      });
    expect(expiredAssignRes.status).toBe(201);
    const expiredSessionAttempt = await request(app)
      .post('/api/pt-sessions')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        assignmentId: expiredAssignRes.body.data.id,
        status: 'COMPLETED',
      });
    expect(expiredSessionAttempt.status).toBe(400);
    expect(expiredSessionAttempt.body.code).toBe('PT_PACKAGE_EXPIRED');

    await auditService.flush();
    expect(db.auditLogs.some((l) => l.action === 'PT_MEMBER_ASSIGNED')).toBe(true);
    expect(db.auditLogs.some((l) => l.action === 'PT_SESSION_LOGGED')).toBe(true);
  });

  it('calculates monthly commissions accurately across PERCENTAGE_OF_PT, FLAT_PER_SESSION & HYBRID, blocks duplicate payouts (409), and isolates branches (403)', async () => {
    const ip = '198.51.100.92';
    const expiryIso = new Date(Date.now() + 30 * 86_400_000).toISOString();

    // 1. PERCENTAGE_OF_PT trainer: 10,000 INR base + 30% PT share
    const trPct = await request(app)
      .post('/api/trainers')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Coach Alpha Pct',
        commissionModel: 'PERCENTAGE_OF_PT',
        commissionRate: 30,
        baseSalaryInPaise: 1_000_000,
      });
    expect(trPct.status).toBe(201);

    // 2. FLAT_PER_SESSION trainer: 8,000 INR base + 500 INR/session (50,000 paise)
    const trFlat = await request(app)
      .post('/api/trainers')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Coach Beta Flat',
        commissionModel: 'FLAT_PER_SESSION',
        commissionRate: 50_000,
        baseSalaryInPaise: 800_000,
      });
    expect(trFlat.status).toBe(201);

    // 3. HYBRID trainer: 12,000 INR base + 20% PT + 200 INR/session (20,000 paise)
    const trHybrid = await request(app)
      .post('/api/trainers')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Coach Gamma Hybrid',
        commissionModel: 'HYBRID',
        commissionRate: 20,
        sessionRateInPaise: 20_000,
        baseSalaryInPaise: 1_200_000,
      });
    expect(trHybrid.status).toBe(201);

    // Assign PT packages in currentMonth
    const aPct = await request(app)
      .post(`/api/trainers/${trPct.body.data.id}/assign`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member1ProfileId,
        packageTitle: 'Pct Package',
        totalSessions: 8,
        packageFeeInPaise: 1_500_000, // Rs 15,000 -> 30% = 450,000 paise
        expiryDate: expiryIso,
      });
    expect(aPct.status).toBe(201);

    const aFlat = await request(app)
      .post(`/api/trainers/${trFlat.body.data.id}/assign`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member2UserId,
        packageTitle: 'Flat Package',
        totalSessions: 8,
        packageFeeInPaise: 1_000_000,
        expiryDate: expiryIso,
      });
    expect(aFlat.status).toBe(201);

    const aHybrid = await request(app)
      .post(`/api/trainers/${trHybrid.body.data.id}/assign`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: member1UserId,
        packageTitle: 'Hybrid Package',
        totalSessions: 10,
        packageFeeInPaise: 2_000_000, // 20% = 400,000 paise
        expiryDate: expiryIso,
      });
    expect(aHybrid.status).toBe(201);

    // Log 3 completed sessions for Flat & 4 completed sessions for Hybrid
    for (let i = 0; i < 3; i++) {
      await request(app)
        .post('/api/pt-sessions')
        .set('X-Forwarded-For', ip)
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({ assignmentId: aFlat.body.data.id, status: 'COMPLETED' });
    }
    for (let i = 0; i < 4; i++) {
      await request(app)
        .post('/api/pt-sessions')
        .set('X-Forwarded-For', ip)
        .set('Authorization', `Bearer ${trainerToken}`)
        .send({ assignmentId: aHybrid.body.data.id, status: 'COMPLETED' });
    }

    const commRes = await request(app)
      .get(`/api/trainers/commissions?month=${currentMonthKey}`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(commRes.status).toBe(200);

    const pctRow = commRes.body.data.entries.find((e: any) => e.trainerId === trPct.body.data.id);
    const flatRow = commRes.body.data.entries.find((e: any) => e.trainerId === trFlat.body.data.id);
    const hybridRow = commRes.body.data.entries.find((e: any) => e.trainerId === trHybrid.body.data.id);

    expect(pctRow.commissionEarnedInPaise).toBe(450_000);
    expect(pctRow.totalPayableInPaise).toBe(1_450_000);

    expect(flatRow.sessionsCompleted).toBe(3);
    expect(flatRow.commissionEarnedInPaise).toBe(150_000);
    expect(flatRow.totalPayableInPaise).toBe(950_000);

    expect(hybridRow.sessionsCompleted).toBe(4);
    expect(hybridRow.commissionEarnedInPaise).toBe(480_000); // 400,000 (20% of 2M) + 80,000 (4 * 20,000)
    expect(hybridRow.totalPayableInPaise).toBe(1_680_000);

    // RBAC check: TRAINER blocked (403) from marking payouts paid
    const trainerPayForbidden = await request(app)
      .post(`/api/trainers/${trHybrid.body.data.id}/payouts/mark-paid`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ month: currentMonthKey, paymentMethod: 'UPI' });
    expect(trainerPayForbidden.status).toBe(403);

    // BRANCH_ADMIN marks payout PAID -> succeeds once, rejects second duplicate call with 409!
    const payOnce = await request(app)
      .post(`/api/trainers/${trHybrid.body.data.id}/payouts/mark-paid`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branchAdminToken}`)
      .send({
        month: currentMonthKey,
        paymentMethod: 'UPI',
        notes: 'Settled via Studio UPI',
      });
    expect(payOnce.status).toBe(201);
    expect(payOnce.body.data.status).toBe('PAID');
    expect(payOnce.body.data.totalPayableInPaise).toBe(1_680_000);

    const payDuplicate = await request(app)
      .post(`/api/trainers/${trHybrid.body.data.id}/payouts/mark-paid`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branchAdminToken}`)
      .send({ month: currentMonthKey, paymentMethod: 'BANK_TRANSFER' });
    expect(payDuplicate.status).toBe(409);
    expect(payDuplicate.body.code).toBe('DUPLICATE_PAYOUT');

    // Cross-branch 403 checks
    const crossTrainerMembers = await request(app)
      .get(`/api/trainers/${trPct.body.data.id}/members`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(crossTrainerMembers.status).toBe(403);

    const crossAssignMember = await request(app)
      .post(`/api/trainers/${trPct.body.data.id}/assign`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: branch2MemberProfileId,
        packageTitle: 'Cross Branch Leak Test',
        totalSessions: 5,
        packageFeeInPaise: 500_000,
        expiryDate: expiryIso,
      });
    expect(crossAssignMember.status).toBe(403);

    const branch2Trainers = await request(app)
      .get('/api/trainers')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(branch2Trainers.status).toBe(200);
    expect(branch2Trainers.body.data.trainers).toHaveLength(0);
  });
});
