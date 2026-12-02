import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { CURATED_FOODS } from '../../prisma/foods-catalog';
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

describe('Food Library, Diet Chart Builder & PDF Export APIs (Supertest)', () => {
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
    roster[0].profile.whatsappNumber = '+919876543210';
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
      foods: CURATED_FOODS.map((food) => ({
        ...food,
        isGlobal: true,
        branchId: null,
      })),
    });

    member1UserId = roster[0].user.id;
    member1ProfileId = roster[0].profile.id;
    branch2MemberUserId = branch2Member.user.id;

    adminToken = generateAccessToken({ id: admin.id, role: 'ADMIN', branchId: 'branch-primary-001' });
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

  it('filters GET /api/foods by dietType, category, and search, and scopes custom POST /api/foods by branch', async () => {
    const ip = '198.51.100.81';

    const allRes = await request(app)
      .get('/api/foods')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.length).toBeGreaterThanOrEqual(45);

    const vegProteinRes = await request(app)
      .get('/api/foods?category=Protein&dietType=Veg')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(vegProteinRes.status).toBe(200);
    expect(vegProteinRes.body.data.length).toBeGreaterThanOrEqual(2);
    expect(
      vegProteinRes.body.data.every((f: any) => f.category === 'Protein' && f.dietType === 'Veg')
    ).toBe(true);

    const searchRes = await request(app)
      .get('/api/foods?search=Chicken')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.some((f: any) => f.id === 'food-chicken-breast')).toBe(true);

    // Member cannot add foods
    const memberCreate = await request(app)
      .post('/api/foods')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        name: 'Custom Bar',
        category: 'Supplements',
        servingSize: '1 bar (60g)',
        calories: 220,
        proteinG: 20,
        carbsG: 18,
        fatsG: 7,
        dietType: 'Veg',
      });
    expect(memberCreate.status).toBe(403);

    // Trainer creates Branch 1 custom food -> visible to Branch 1, hidden from Branch 2
    const customRes = await request(app)
      .post('/api/foods')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        name: 'Studio Protein Laddu',
        category: 'Protein',
        servingSize: '1 piece (40g)',
        calories: 170,
        proteinG: 14,
        carbsG: 16,
        fatsG: 5,
        dietType: 'Veg',
      });
    expect(customRes.status).toBe(201);
    expect(customRes.body.data.branchId).toBe('branch-primary-001');
    expect(customRes.body.data.isGlobal).toBe(false);

    const branch2Search = await request(app)
      .get('/api/foods?search=Laddu')
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(branch2Search.status).toBe(200);
    expect(branch2Search.body.data).toHaveLength(0);
  });

  it('saves 5-meal diet chart, recalculates macros server-side, exports PDF, writes AuditLog & enforces cross-branch 403', async () => {
    const ip = '198.51.100.82';

    // Invalid body rejected (calories too low, empty meals)
    const invalidPut = await request(app)
      .put(`/api/members/${member1UserId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        planTitle: 'Bad Plan',
        goal: 'Cutting',
        dietPreference: 'Veg',
        targetCalories: 200,
        targetProteinG: 5,
        targetCarbsG: 10,
        targetFatsG: 5,
        meals: [],
      });
    expect(invalidPut.status).toBe(400);

    // PDF returns 404 before a plan exists
    const pdfBefore = await request(app)
      .get(`/api/members/${member1UserId}/diet/pdf`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pdfBefore.status).toBe(404);

    // Attempt to tamper calories/macros in request body -> server ignores client math and computes from DB
    const saveRes = await request(app)
      .put(`/api/members/${member1UserId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${trainerToken}`)
      .send({
        planTitle: 'Lean Recomp — 2200 kcal',
        goal: 'Body Recomp',
        dietPreference: 'Non-Veg',
        targetCalories: 2200,
        targetProteinG: 150,
        targetCarbsG: 220,
        targetFatsG: 65,
        waterTargetLiters: 4.0,
        supplementsNote: '5g Creatine + 2000 IU Vitamin D3',
        meals: [
          {
            slotName: 'Breakfast',
            time: '08:00 AM',
            items: [
              { foodId: 'food-whole-eggs', servings: 1.5, calories: 9999, proteinG: 999 },
              { foodId: 'food-rolled-oats', servings: 1 },
            ],
            notes: 'Cook eggs with minimal ghee',
          },
          {
            slotName: 'Pre-Workout',
            time: '11:30 AM',
            items: [{ foodId: 'food-banana', servings: 1 }],
          },
          {
            slotName: 'Lunch',
            time: '01:30 PM',
            items: [
              { foodId: 'food-chicken-breast', servings: 2 },
              { foodId: 'food-white-rice', servings: 1 },
            ],
          },
          {
            slotName: 'Post-Workout',
            time: '05:30 PM',
            items: [{ foodId: 'food-whey-isolate', servings: 1 }],
          },
          {
            slotName: 'Dinner',
            time: '08:30 PM',
            items: [
              { foodId: 'food-paneer-low-fat', servings: 1 },
              { foodId: 'food-chapati-roti', servings: 1 },
            ],
          },
        ],
      });

    expect(saveRes.status).toBe(200);
    const saved = saveRes.body.data;
    expect(saved.meals).toHaveLength(5);
    // Breakfast: Whole Eggs (144 * 1.5 = 216 kcal, 12.6 * 1.5 = 18.9g) + Oats (190 kcal, 6.5g) = 406 kcal, 25.4g P
    expect(saved.meals[0].items[0].calories).toBe(216);
    expect(saved.meals[0].items[0].proteinG).toBe(18.9);
    expect(saved.meals[0].mealTotals.calories).toBe(406);
    expect(saved.meals[0].mealTotals.proteinG).toBe(25.4);
    // Total across 5 meals: 406 + 105 + (330+195) + 118 + (210+210) = 1574 kcal
    expect(saved.totals.calories).toBe(1574);
    expect(saved.totals.proteinG).toBe(145.7);
    expect(saved.targetComparison.calorieDiff).toBe(-626);

    await auditService.flush();
    expect(
      db.auditLogs.some(
        (log) => log.action === 'MEMBER_DIET_UPDATED' && log.targetId === member1ProfileId
      )
    ).toBe(true);

    // Member 1 can read own diet chart & download PDF; Member 2 is blocked (403); Member 1 cannot PUT
    const memberReadOwn = await request(app)
      .get(`/api/members/${member1ProfileId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`);
    expect(memberReadOwn.status).toBe(200);
    expect(memberReadOwn.body.data.member.whatsappNumber).toBe('+919876543210');
    expect(memberReadOwn.body.data.plan.totals.calories).toBe(1574);

    const memberReadOther = await request(app)
      .get(`/api/members/${member1UserId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member2Token}`);
    expect(memberReadOther.status).toBe(403);

    const memberMutate = await request(app)
      .put(`/api/members/${member1UserId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`)
      .send({
        planTitle: 'Hack',
        goal: 'Cutting',
        dietPreference: 'Veg',
        targetCalories: 1500,
        targetProteinG: 120,
        targetCarbsG: 140,
        targetFatsG: 45,
        meals: [{ slotName: 'Lunch', time: '01:00 PM', items: [{ foodId: 'food-paneer-low-fat', servings: 1 }] }],
      });
    expect(memberMutate.status).toBe(403);

    // Cross-branch 403 isolation
    const crossRead = await request(app)
      .get(`/api/members/${member1UserId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${branch2AdminToken}`);
    expect(crossRead.status).toBe(403);

    const crossWrite = await request(app)
      .put(`/api/members/${branch2MemberUserId}/diet`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        planTitle: 'Cross Branch Attempt',
        goal: 'Maintenance',
        dietPreference: 'Veg',
        targetCalories: 2000,
        targetProteinG: 130,
        targetCarbsG: 200,
        targetFatsG: 60,
        meals: [{ slotName: 'Lunch', time: '01:00 PM', items: [{ foodId: 'food-paneer-low-fat', servings: 1 }] }],
      });
    expect(crossWrite.status).toBe(403);

    // Export PDF Diet Chart
    const pdfRes = await request(app)
      .get(`/api/members/${member1UserId}/diet/pdf`)
      .set('X-Forwarded-For', ip)
      .set('Authorization', `Bearer ${member1Token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const pdfMemberCode = memberReadOwn.body.data.member.memberCode;
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.headers['content-disposition']).toContain(`Diet-Chart-${pdfMemberCode}.pdf`);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
