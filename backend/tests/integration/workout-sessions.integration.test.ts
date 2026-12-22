import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app, { prisma } from '../../src/app';
import { CURATED_EXERCISES } from '../../prisma/exercises-catalog';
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

describe('Wave 1 Persistent Workout Sessions & PRs API (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;

  let adminToken = '';
  let trainerToken = '';
  let branch2AdminToken = '';
  let member1Token = '';
  let member2Token = '';
  let member1ProfileId = '';
  let member1UserId = '';
  let sampleExerciseId = '';
  let secondExerciseId = '';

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
    const trainer = buildStaffUser('TRAINER', { branchId: 'branch-primary-001' });
    const branch2Admin = buildAdminUser({
      id: 'admin-branch-2',
      email: 'admin.b2@lakzee.test',
      branchId: 'branch-secondary-002',
    });
    const roster = createSequentialMemberRoster();
    const branch2Member = buildMemberPair({
      userId: 'user-branch2-001',
      profileId: 'profile-branch2-001',
      branchId: 'branch-secondary-002',
      memberId: '001',
      email: 'm.b2@lakzee.test',
    });

    const exercises = CURATED_EXERCISES.slice(0, 5).map((ex, i) => ({
      ...ex,
      id: ex.id || `ex-${i + 1}`,
      isGlobal: true,
      branchId: null,
    }));
    sampleExerciseId = exercises[0].id;
    secondExerciseId = exercises[1].id;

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
      users: [admin, trainer, branch2Admin, ...roster.map((r) => r.user), branch2Member.user],
      memberProfiles: [...roster.map((r) => r.profile), branch2Member.profile],
      exercises,
      memberWorkouts: [
        {
          id: 'mw-1',
          branchId: 'branch-primary-001',
          memberId: roster[0].profile.id,
          planTitle: 'Push / Pull / Legs',
          routineNote: 'Strict 2 min rest on compounds',
          assignedDays: [
            {
              dayName: 'Day 1 - Push',
              exercises: [
                { exerciseId: sampleExerciseId, sets: 3, reps: '8-10', restSeconds: 90 },
              ],
            },
          ],
        },
      ],
    });

    member1ProfileId = roster[0].profile.id;
    member1UserId = roster[0].user.id;
    adminToken = generateAccessToken({ id: admin.id, role: admin.role, branchId: 'branch-primary-001' });
    trainerToken = generateAccessToken({ id: trainer.id, role: trainer.role, branchId: 'branch-primary-001' });
    branch2AdminToken = generateAccessToken({
      id: branch2Admin.id,
      role: branch2Admin.role,
      branchId: 'branch-secondary-002',
    });
    member1Token = generateAccessToken({ id: roster[0].user.id, role: 'MEMBER', branchId: 'branch-primary-001' });
    member2Token = generateAccessToken({ id: roster[1].user.id, role: 'MEMBER', branchId: 'branch-primary-001' });
  });

  it('saves a live workout session idempotently, computes volume & PRs, and serves history prefill', async () => {
    const payload = {
      clientSessionId: 'offline-uuid-001',
      title: 'Day 1 - Push',
      routineDayName: 'Day 1 - Push',
      durationSeconds: 3200,
      effortMode: 'RIR',
      sets: [
        {
          exerciseId: sampleExerciseId,
          exerciseName: 'Barbell Bench Press',
          muscleGroup: 'Chest',
          orderIndex: 0,
          setNumber: 1,
          setType: 'WARMUP',
          weightKg: 40,
          reps: 10,
          completed: true,
        },
        {
          exerciseId: sampleExerciseId,
          exerciseName: 'Barbell Bench Press',
          muscleGroup: 'Chest',
          orderIndex: 0,
          setNumber: 2,
          setType: 'WORKING',
          weightKg: 80,
          reps: 8,
          rir: 2,
          completed: true,
        },
        {
          exerciseId: sampleExerciseId,
          exerciseName: 'Barbell Bench Press',
          muscleGroup: 'Chest',
          orderIndex: 0,
          setNumber: 3,
          setType: 'FAILURE',
          weightKg: 85,
          reps: 6,
          rir: 0,
          completed: true,
        },
      ],
    };

    // Warm empty caches BEFORE saving (regression test for scopedCacheKey invalidation)
    const emptyList = await request(app)
      .get('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(emptyList.status).toBe(200);
    expect(emptyList.body.data).toEqual([]);
    const emptyPrs = await request(app)
      .get('/api/portal/workout-prs')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(emptyPrs.status).toBe(200);
    expect(emptyPrs.body.data).toEqual([]);

    const createRes = await request(app)
      .post('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`)
      .send(payload);

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.totalVolumeKg).toBe(80 * 8 + 85 * 6); // warmup excluded
    expect(createRes.body.data.completedSets).toBe(3);
    expect(createRes.body.meta.newPrs.length).toBeGreaterThanOrEqual(3);

    // Immediately re-read list & PRs -> cache MUST have been invalidated
    const listAfter = await request(app)
      .get('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(listAfter.body.data.length).toBe(1);
    const prsAfter = await request(app)
      .get('/api/portal/workout-prs')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(prsAfter.body.data.length).toBeGreaterThanOrEqual(3);

    // Idempotent retry with same clientSessionId returns 200 without duplicating
    const retryRes = await request(app)
      .post('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`)
      .send(payload);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.meta.deduplicated).toBe(true);
    expect(retryRes.body.data.id).toBe(createRes.body.data.id);

    // Exercise history returns last completed sets for prefill
    const historyRes = await request(app)
      .get('/api/portal/exercises/barbell-bench-press/history')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.lastSets.length).toBe(3);
    expect(historyRes.body.data.trend[0].topWeight).toBe(85);
  });

  it('recomputes PRs on edit & delete and enforces cross-member / cross-branch RBAC', async () => {
    const first = await request(app)
      .post('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        title: 'Day A',
        startedAt: '2026-12-01T08:00:00Z',
        sets: [
          { exerciseName: 'Back Squat', orderIndex: 0, setNumber: 1, setType: 'WORKING', weightKg: 100, reps: 5, completed: true },
        ],
      });
    const second = await request(app)
      .post('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        title: 'Day B',
        startedAt: '2026-12-04T08:00:00Z',
        sets: [
          { exerciseName: 'Back Squat', orderIndex: 0, setNumber: 1, setType: 'WORKING', weightKg: 120, reps: 5, completed: true },
        ],
      });

    // Member 2 cannot view or delete Member 1's session
    const forbiddenView = await request(app)
      .get(`/api/portal/workout-sessions/${first.body.data.id}`)
      .set('Authorization', `Bearer ${member2Token}`);
    expect(forbiddenView.status).toBe(404);

    // Same-branch trainer/admin can inspect Member 1's sessions & PRs
    const trainerList = await request(app)
      .get(`/api/members/${member1ProfileId}/workout-sessions`)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(trainerList.status).toBe(200);
    expect(trainerList.body.data.length).toBe(2);

    // Cross-branch admin is blocked
    const crossBranch = await request(app)
      .get(`/api/members/${member1UserId}/workout-prs`)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(crossBranch.status).toBe(403);

    // Edit top session downward -> PR updates immediately
    const patchRes = await request(app)
      .patch(`/api/portal/workout-sessions/${second.body.data.id}`)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        sets: [
          { exerciseName: 'Back Squat', orderIndex: 0, setNumber: 1, setType: 'WORKING', weightKg: 110, reps: 5, completed: true },
        ],
      });
    expect(patchRes.status).toBe(200);

    const prsAfterPatch = await request(app)
      .get('/api/portal/workout-prs')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(
      prsAfterPatch.body.data.find((r: any) => r.recordType === 'BEST_WEIGHT')?.value
    ).toBe(110);

    // Delete top session -> PR falls back to 100 kg
    const delRes = await request(app)
      .delete(`/api/portal/workout-sessions/${second.body.data.id}`)
      .set('Authorization', `Bearer ${member1Token}`);
    expect(delRes.status).toBe(200);

    const prsAfterDelete = await request(app)
      .get(`/api/members/${member1ProfileId}/workout-prs`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(
      prsAfterDelete.body.data.find((r: any) => r.recordType === 'BEST_WEIGHT')?.value
    ).toBe(100);
  });

  it('allows applying session edits back to an assigned structured routine', async () => {
    const sess = await request(app)
      .post('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        title: 'Day 1 - Push',
        sets: [
          {
            exerciseId: sampleExerciseId,
            exerciseName: 'Bench Press',
            orderIndex: 0,
            setNumber: 1,
            weightKg: 60,
            reps: 10,
            completed: true,
          },
        ],
      });

    const applyRes = await request(app)
      .post(`/api/portal/workout-sessions/${sess.body.data.id}/apply-to-routine`)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        dayName: 'Day 1 - Push',
        exercises: [
          { exerciseId: sampleExerciseId, sets: 4, reps: '8-12', restSeconds: 120 },
          { exerciseId: secondExerciseId, sets: 3, reps: '12' },
        ],
      });

    expect(applyRes.status).toBe(200);
    expect(applyRes.body.data.assignedDays[0].exercises.length).toBe(2);
    expect(applyRes.body.data.assignedDays[0].exercises[0].sets).toBe(4);
  });
});
