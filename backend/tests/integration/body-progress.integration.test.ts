import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app, { prisma } from '../../src/app';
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

describe('Body Progress Tracker & Measurement Analytics APIs (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;

  let adminToken = '';
  let branchAdminToken = '';
  let superAdminToken = '';
  let trainerToken = '';
  let branch2AdminToken = '';
  let member1Token = '';
  let member2Token = '';

  let member1UserId = '';
  let member1ProfileId = '';
  let branch2MemberUserId = '';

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
      id: 'branch-admin-1',
      email: 'branch.admin@lakzee.test',
      branchId: 'branch-primary-001',
    });
    const superAdmin = buildStaffUser('SUPER_ADMIN', {
      id: 'super-admin-1',
      email: 'super@lakzee.test',
      branchId: 'branch-primary-001',
    });
    const trainer = buildStaffUser('TRAINER', { branchId: 'branch-primary-001' });
    const branch2Admin = buildAdminUser({
      id: 'admin-branch-2',
      email: 'admin.b2@lakzee.test',
      branchId: 'branch-secondary-002',
    });

    const roster = createSequentialMemberRoster();
    roster[0].profile.heightCm = 178;
    const branch2Member = buildMemberPair({
      userId: 'user-branch2-001',
      profileId: 'profile-branch2-001',
      branchId: 'branch-secondary-002',
      memberId: '001',
      email: 'm.b2@lakzee.test',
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
      users: [admin, branchAdmin, superAdmin, trainer, branch2Admin, ...roster.map((r) => r.user), branch2Member.user],
      memberProfiles: [...roster.map((r) => r.profile), branch2Member.profile],
    });

    member1UserId = roster[0].user.id;
    member1ProfileId = roster[0].profile.id;
    branch2MemberUserId = branch2Member.user.id;

    adminToken = generateAccessToken({ id: admin.id, role: admin.role, branchId: 'branch-primary-001' });
    branchAdminToken = generateAccessToken({
      id: branchAdmin.id,
      role: 'BRANCH_ADMIN',
      branchId: 'branch-primary-001',
    });
    superAdminToken = generateAccessToken({
      id: superAdmin.id,
      role: 'SUPER_ADMIN',
      branchId: 'branch-primary-001',
    });
    trainerToken = generateAccessToken({ id: trainer.id, role: 'TRAINER', branchId: 'branch-primary-001' });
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
    member2Token = generateAccessToken({
      id: roster[1].user.id,
      role: 'MEMBER',
      branchId: 'branch-primary-001',
    });
  });

  it('validates bodyFatPercent (3-60) & weightKg on POST /api/members/:id/progress and rejects MEMBER mutations', async () => {
    const ip = '198.51.100.71';

    const invalidFatLow = await request(app)
      .post(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ weightKg: 75, bodyFatPercent: 2.1 });
    expect(invalidFatLow.status).toBe(400);

    const invalidFatHigh = await request(app)
      .post(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({ weightKg: 75, bodyFatPercent: 65 });
    expect(invalidFatHigh.status).toBe(400);

    const memberWriteForbidden = await request(app)
      .post(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({ weightKg: 75 });
    expect(memberWriteForbidden.status).toBe(403);
  });

  it('logs chronological measurements, computes BMI & deltas, writes AuditLogs, and supports admin delete', async () => {
    const ip = '198.51.100.72';

    const p1 = await request(app)
      .post(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        recordedAt: '2026-09-01T08:00:00.000Z',
        weightKg: 82.0,
        bodyFatPercent: 21.5,
        chestCm: 99.0,
        armCm: 35.5,
        waistCm: 89.0,
        notes: 'Baseline assessment',
      });
    expect(p1.status).toBe(201);

    const p2 = await request(app)
      .post(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        recordedAt: '2026-10-01T08:00:00.000Z',
        weightKg: 80.5,
        bodyFatPercent: 20.1,
        chestCm: 100.0,
        armCm: 36.2,
        waistCm: 87.5,
        notes: 'Week 4 cut',
      });
    expect(p2.status).toBe(201);

    const p3 = await request(app)
      .post(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        recordedAt: '2026-11-01T08:00:00.000Z',
        weightKg: 79.6,
        bodyFatPercent: 19.0,
        chestCm: 101.2,
        armCm: 37.0,
        waistCm: 86.0,
        notes: 'End of block lean out',
      });
    expect(p3.status).toBe(201);

    // Query chronological trend & summary
    const getRes = await request(app)
      .get(`/api/members/${member1ProfileId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`);

    expect(getRes.status).toBe(200);
    const { entries, summary } = getRes.body.data;
    expect(entries).toHaveLength(3);
    expect(entries.map((e: any) => e.weightKg)).toEqual([82, 80.5, 79.6]);
    expect(summary.totalEntries).toBe(3);
    expect(summary.heightCm).toBe(178);
    expect(summary.weightKg).toBe(79.6);
    expect(summary.bmi).toBe(25.1); // 79.6 / (1.78^2) = 25.12 -> 25.1
    expect(summary.weightChange).toBe(-2.4);
    expect(summary.armChange).toBe(1.5);
    expect(summary.waistChange).toBe(-3.0);
    expect(summary.vsPrevious.weightChange).toBe(-0.9);
    expect(summary.vsPrevious.armChange).toBe(0.8);

    // Member can read own progress, forbidden from another member's progress
    const selfRead = await request(app)
      .get(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`);
    expect(selfRead.status).toBe(200);

    const otherRead = await request(app)
      .get(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member2Token}`);
    expect(otherRead.status).toBe(403);

    // Cross-branch isolation on GET / POST / DELETE
    const crossGet = await request(app)
      .get(`/api/members/${branch2MemberUserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branchAdminToken}`);
    expect(crossGet.status).toBe(403);

    const crossPost = await request(app)
      .post(`/api/members/${branch2MemberUserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branchAdminToken}`)
      .send({ weightKg: 70 });
    expect(crossPost.status).toBe(403);

    // TRAINER cannot delete entries; BRANCH_ADMIN / SUPER_ADMIN can
    const entryToDelete = entries[1].id;
    const trainerDelete = await request(app)
      .delete(`/api/members/${member1UserId}/progress/${entryToDelete}`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trainerDelete.status).toBe(403);

    const crossBranchDelete = await request(app)
      .delete(`/api/members/${member1UserId}/progress/${entryToDelete}`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(crossBranchDelete.status).toBe(403);

    const branchAdminDelete = await request(app)
      .delete(`/api/members/${member1UserId}/progress/${entryToDelete}`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branchAdminToken}`);
    expect(branchAdminDelete.status).toBe(200);

    // SUPER_ADMIN can read after delete
    const afterDelete = await request(app)
      .get(`/api/members/${member1UserId}/progress`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.data.entries).toHaveLength(2);
    expect(db.auditLogs.some((a) => a.action === 'BODY_PROGRESS_LOGGED')).toBe(true);
    expect(db.auditLogs.some((a) => a.action === 'BODY_PROGRESS_DELETED')).toBe(true);
  });
});
