import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app, { prisma } from '../../src/app';
import { CURATED_EXERCISES } from '../../prisma/exercises-catalog';
import { seedExercises } from '../../prisma/seed-exercises';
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

describe('Classic-to-Modern Exercise Library & Member Workout APIs (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;

  let adminToken = '';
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
      exercises: CURATED_EXERCISES.map((ex) => ({ ...ex, isGlobal: true, branchId: null })),
    });

    member1UserId = roster[0].user.id;
    member1ProfileId = roster[0].profile.id;
    branch2MemberUserId = branch2Member.user.id;

    adminToken = generateAccessToken({ id: admin.id, role: admin.role, branchId: 'branch-primary-001' });
    trainerToken = generateAccessToken({ id: trainer.id, role: trainer.role, branchId: 'branch-primary-001' });
    branch2AdminToken = generateAccessToken({
      id: branch2Admin.id,
      role: branch2Admin.role,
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

  it('seedExercises runs idempotently across multiple executions without duplicating records', async () => {
    const firstRun = await seedExercises(prisma);
    const secondRun = await seedExercises(prisma);

    expect(firstRun.seeded).toBe(0);
    expect(secondRun.seeded).toBe(0);
    expect(db.exercises.length).toBeGreaterThanOrEqual(40);
    expect(db.exercises.length).toBe(CURATED_EXERCISES.length);
  });

  it('GET /api/exercises supports filtering by era, muscleGroup, equipment, and search', async () => {
    const ip = '198.51.100.41';

    const allRes = await request(app)
      .get('/api/exercises')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.length).toBeGreaterThanOrEqual(40);

    const goldenRes = await request(app)
      .get('/api/exercises?era=Golden%20Era&muscleGroup=Shoulders')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(goldenRes.status).toBe(200);
    expect(goldenRes.body.data.length).toBeGreaterThanOrEqual(2);
    expect(
      goldenRes.body.data.every(
        (ex: any) => ex.era === 'Golden Era' && ex.muscleGroup === 'Shoulders'
      )
    ).toBe(true);

    const kbSearchRes = await request(app)
      .get('/api/exercises?equipment=Kettlebell&search=Swing')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(kbSearchRes.status).toBe(200);
    expect(kbSearchRes.body.data.some((ex: any) => ex.name === 'Kettlebell Swing')).toBe(true);
  });

  it('POST /api/exercises enforces RBAC and isolates custom exercises per branch', async () => {
    const ip = '198.51.100.42';

    const memberForbidden = await request(app)
      .post('/api/exercises')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        name: 'Forbidden Member Curl',
        muscleGroup: 'Biceps',
        equipment: 'Dumbbell',
        era: 'Golden Era',
        difficulty: 'Beginner',
        defaultSets: 3,
        defaultReps: '12',
        formCue: 'Keep elbows tucked.',
      });
    expect(memberForbidden.status).toBe(403);

    const createdRes = await request(app)
      .post('/api/exercises')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        name: 'Chest-Supported Incline Seal Row',
        muscleGroup: 'Back',
        equipment: 'Dumbbell',
        era: 'Modern Biomechanical',
        difficulty: 'Intermediate',
        defaultSets: 4,
        defaultReps: '10-12',
        formCue: 'Keep chest pinned on bench and drive elbows back smoothly.',
      });
    expect(createdRes.status).toBe(201);
    expect(createdRes.body.data.isGlobal).toBe(false);
    expect(createdRes.body.data.branchId).toBe('branch-primary-001');

    // Visible in branch-primary-001
    const br1List = await request(app)
      .get('/api/exercises?search=Seal%20Row')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(br1List.body.data).toHaveLength(1);

    // Hidden from branch-secondary-002
    const br2List = await request(app)
      .get('/api/exercises?search=Seal%20Row')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(br2List.body.data).toHaveLength(0);
  });

  it('PUT & GET /api/members/:id/workouts assigns populated exercises and enforces branch/self isolation', async () => {
    const ip = '198.51.100.43';

    const assignRes = await request(app)
      .put(`/api/members/${member1UserId}/workouts`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        planTitle: 'Push / Pull / Legs',
        assignedDays: [
          {
            dayName: 'Day 1 - Push',
            exercises: [
              {
                exerciseId: 'ex-bench-press',
                sets: 4,
                reps: '6-8',
                restSeconds: 120,
                notes: 'Controlled 2s eccentric',
              },
              {
                exerciseId: 'ex-arnold-press',
                sets: 3,
                reps: '10-12',
                restSeconds: 90,
              },
            ],
          },
        ],
      });

    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.planTitle).toBe('Push / Pull / Legs');
    expect(assignRes.body.data.assignedDays[0].exercises[0].exercise.name).toBe('Bench Press');
    expect(assignRes.body.data.assignedDays[0].exercises[1].exercise.era).toBe('Golden Era');

    // Queryable via either MemberProfile.id or User.id
    const byProfileRes = await request(app)
      .get(`/api/members/${member1ProfileId}/workouts`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(byProfileRes.status).toBe(200);
    expect(byProfileRes.body.data.assignedDays).toHaveLength(1);

    // Member can read their own plan, but cannot read someone else's plan
    const selfRead = await request(app)
      .get(`/api/members/${member1UserId}/workouts`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`);
    expect(selfRead.status).toBe(200);

    const otherMemberRead = await request(app)
      .get(`/api/members/${member1UserId}/workouts`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member2Token}`);
    expect(otherMemberRead.status).toBe(403);

    // Cross-branch admin cannot mutate member in another branch
    const crossBranchPut = await request(app)
      .put(`/api/members/${branch2MemberUserId}/workouts`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        planTitle: 'Unauthorized',
        assignedDays: [
          {
            dayName: 'Day 1',
            exercises: [{ exerciseId: 'ex-bench-press', sets: 3, reps: '10' }],
          },
        ],
      });
    expect(crossBranchPut.status).toBe(403);
  });
});
