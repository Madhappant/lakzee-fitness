import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import app, { prisma } from '../../src/app';
import { memoryCache } from '../../src/utils/cache';
import { generateAccessToken } from '../../src/utils/jwt';
import { InMemoryPrismaDatabase } from '../factories/in-memory-db.factory';
import { createSequentialMemberRoster, resetMemberFactorySequence } from '../factories/member.factory';
import { resetUserFactorySequence } from '../factories/user.factory';

describe('v1.2.0 Member Portal Suite API (Supertest)', () => {
  const db = new InMemoryPrismaDatabase();
  let restoreDb: (() => void) | null = null;
  let member1Token = '';
  let member2Token = '';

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
    const roster = createSequentialMemberRoster();
    db.reset({
      users: roster.map((r) => r.user),
      memberProfiles: roster.map((r) => r.profile),
    });
    member1Token = generateAccessToken({ id: roster[0].user.id, role: 'MEMBER', branchId: 'branch-primary-001' });
    member2Token = generateAccessToken({ id: roster[1].user.id, role: 'MEMBER', branchId: 'branch-primary-001' });
  });

  it('handles routines, preferences, self-progress, journal CRUD, summary, export, and member isolation', async () => {
    const routine = await request(app)
      .post('/api/portal/routines')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        folder: 'PPL',
        title: 'Push Power',
        colorToken: 'emerald',
        assignedWeekdays: ['mon', 'thu'],
        rotationOrder: 1,
        exercises: [{ exerciseName: 'Barbell Bench Press', muscleGroup: 'Chest', sets: 4, reps: '6-8', restSeconds: 120 }],
      });
    expect(routine.status).toBe(201);

    // Member 2 cannot delete Member 1's routine
    const crossDel = await request(app)
      .delete(`/api/portal/routines/${routine.body.data.id}`)
      .set('Authorization', `Bearer ${member2Token}`);
    expect(crossDel.status).toBe(404);

    // Preferences
    const prefRes = await request(app)
      .patch('/api/portal/preferences')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({ planMode: 'ROTATION', weeklyGoalDays: 5, preferredUnit: 'kg', goalWeightKg: 74 });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.weeklyGoalDays).toBe(5);

    // Self body progress
    const bp = await request(app)
      .post('/api/portal/progress')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({ weightKg: 76.2, waistCm: 84 });
    expect(bp.status).toBe(201);

    // Journal CRUD
    const note = await request(app)
      .post('/api/portal/journal')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({ title: 'Chest felt strong', body: 'Clean paused reps on bench today', mood: 'STRONG' });
    expect(note.status).toBe(201);

    const search = await request(app)
      .get('/api/portal/journal?search=paused')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(search.status).toBe(200);
    expect(search.body.data).toHaveLength(1);

    // Log session -> summary reflects volume, today routine & awards
    await request(app)
      .post('/api/portal/workout-sessions')
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        title: 'Push Power',
        durationSeconds: 3000,
        sets: [{ exerciseName: 'Barbell Bench Press', muscleGroup: 'Chest', orderIndex: 0, setNumber: 1, weightKg: 80, reps: 8, completed: true }],
      });

    const summary = await request(app)
      .get('/api/portal/summary')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.totals.sessions).toBe(1);
    expect(summary.body.data.todayRoutine.title).toBe('Push Power');
    expect(summary.body.data.preferences.weeklyGoalDays).toBe(5);
    expect(summary.body.data.weightTrend.latestWeightKg).toBe(76.2);

    // Export JSON backup
    const exp = await request(app)
      .get('/api/portal/export')
      .set('Authorization', `Bearer ${member1Token}`);
    expect(exp.status).toBe(200);
    expect(exp.headers['content-disposition']).toContain('lakzee-training-backup-');
    const parsed = JSON.parse(exp.text);
    expect(parsed.routines).toHaveLength(1);
    expect(parsed.journalNotes).toHaveLength(1);
  });
});
