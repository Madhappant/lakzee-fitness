import '../setup';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { InMemoryPrismaDatabase } from '../factories/in-memory-db.factory';
import { buildMemberPair } from '../factories/member.factory';
import { buildAdminUser, DEFAULT_TEST_PASSWORD } from '../factories/user.factory';

describe('Direct UPI QR Checkout, UTR Verification & Admin Approval (Integration)', () => {
  let app: any;
  let prisma: any;
  let memoryCache: any;
  const db = new InMemoryPrismaDatabase();
  let uninstallDb: (() => void) | null = null;

  let memberAToken = '';
  let adminAToken = '';
  let adminBToken = '';

  const seedScenario = () => {
    const now = new Date();
    const tenDaysLater = new Date(now.getTime() + 10 * 86_400_000);
    const fiveDaysAgo = new Date(now.getTime() - 5 * 86_400_000);

    const adminA = buildAdminUser({
      id: 'adm-upi-a',
      email: 'admin.upi.a@lakzee.test',
      branchId: 'branch-a',
    });
    const adminB = buildAdminUser({
      id: 'adm-upi-b',
      email: 'admin.upi.b@lakzee.test',
      branchId: 'branch-b',
    });

    const memberA = buildMemberPair({
      userId: 'u-upi-a',
      profileId: 'mp-upi-a',
      branchId: 'branch-a',
      memberId: '001',
      firstName: 'Karthik',
      lastName: 'Member',
      email: 'karthik.upi@lakzee.test',
      phone: '+919876541111',
    });

    db.reset({
      branches: [
        {
          id: 'branch-a',
          name: 'Lakzee Adyar',
          code: 'BR-001',
          location: 'Adyar',
          status: 'ACTIVE',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'branch-b',
          name: 'Lakzee Anna Nagar',
          code: 'BR-002',
          location: 'Anna Nagar',
          status: 'ACTIVE',
          createdAt: now,
          updatedAt: now,
        },
      ],
      users: [adminA, adminB, memberA.user],
      memberProfiles: [memberA.profile],
      plans: [
        {
          id: 'plan-upi-pro',
          branchId: 'branch-a',
          name: 'Pro Monthly',
          description: 'Full Studio Access',
          price: 1432,
          priceInPaise: 143200,
          durationDays: 30,
          gstPercentage: 18,
          taxPercent: 18,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      subscriptions: [
        {
          id: 'sub-upi-init',
          branchId: 'branch-a',
          memberId: 'mp-upi-a',
          planId: 'plan-upi-pro',
          startDate: fiveDaysAgo,
          endDate: tenDaysLater,
          status: 'ACTIVE',
          paymentStatus: 'PAID',
          paymentMethod: 'UPI',
          balanceAmount: 0,
          createdAt: fiveDaysAgo,
          updatedAt: fiveDaysAgo,
        },
      ],
    });
  };

  beforeAll(async () => {
    process.env.DRY_RUN = 'true';
    const appMod = await import('../../src/app');
    const cacheMod = await import('../../src/utils/cache');
    app = appMod.default;
    prisma = appMod.prisma;
    memoryCache = cacheMod.memoryCache;
    uninstallDb = db.installOnto(prisma);

    memoryCache.clear();
    seedScenario();

    const login = async (email: string) => {
      const res = await request(app).post('/api/auth/login').send({
        email,
        password: DEFAULT_TEST_PASSWORD,
      });
      expect(res.status).toBe(200);
      return (res.body.data.accessToken || res.body.data.token) as string;
    };

    memberAToken = await login('karthik.upi@lakzee.test');
    adminAToken = await login('admin.upi.a@lakzee.test');
    adminBToken = await login('admin.upi.b@lakzee.test');
  });

  afterAll(() => {
    uninstallDb?.();
  });

  beforeEach(() => {
    memoryCache.clear();
    seedScenario();
  });

  it('generates primary & backup upi://pay intents, rejects duplicate UTRs, blocks cross-branch approval, and atomically activates upon verification', async () => {
    // 1. Validate UPI VPA validation in Settings
    const badSettingsRes = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ upiId: 'invalid-upi-handle' });
    expect(badSettingsRes.status).toBe(400);

    const okSettingsRes = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        onlinePaymentMode: 'UPI_DIRECT',
        upiId: '9087689926-xdda@axl',
        upiPayeeName: 'Sakthivel Dharman',
        upiQrImageUrl: '/qr/upi-primary.jpg',
        secondaryUpiId: '9087520750-3@ybl',
        secondaryUpiPayeeName: 'D SAKTHIVEL',
        secondaryUpiQrImageUrl: '/qr/upi-secondary.jpg',
      });
    expect(okSettingsRes.status).toBe(200);

    // 2. Admin generates signed renewal link -> public context includes Primary + Secondary QR config
    const linkRes = await request(app)
      .post('/api/payments/renewal-link/mp-upi-a')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({});
    expect(linkRes.status).toBe(201);
    const token = linkRes.body.data.token as string;

    const ctxRes = await request(app).get(`/api/payments/renewal/${encodeURIComponent(token)}`);
    expect(ctxRes.status).toBe(200);
    expect(ctxRes.body.data.paymentConfig.mode).toBe('UPI_DIRECT');
    expect(ctxRes.body.data.paymentConfig.primary.upiId).toBe('9087689926-xdda@axl');
    expect(ctxRes.body.data.paymentConfig.secondary.upiId).toBe('9087520750-3@ybl');

    // 3. Generate UPI intents for PRIMARY and SECONDARY (ignores tampered price; uses authoritative DB 1432.00)
    const primaryIntentRes = await request(app)
      .post(`/api/payments/renewal/${encodeURIComponent(token)}/upi/intent`)
      .send({ planId: 'plan-upi-pro', amount: 1 });
    expect(primaryIntentRes.status).toBe(201);
    expect(primaryIntentRes.body.data.amountInPaise).toBe(143200);
    expect(primaryIntentRes.body.data.primary.upiUri).toContain('pa=9087689926-xdda%40axl');
    expect(primaryIntentRes.body.data.primary.upiUri).toContain('am=1432.00');
    expect(primaryIntentRes.body.data.secondary.upiUri).toContain('pa=9087520750-3%40ybl');

    // 4. Member submits UTR reference against Secondary Backup QR
    const submitRes = await request(app)
      .post(`/api/payments/renewal/${encodeURIComponent(token)}/upi/submit`)
      .send({
        planId: 'plan-upi-pro',
        utrNumber: '4337 9876 5432',
        upiAccountUsed: 'SECONDARY',
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.data.status).toBe('PENDING_VERIFICATION');
    expect(submitRes.body.data.payment.utrNumber).toBe('433798765432');
    expect(submitRes.body.data.payment.upiAccountUsed).toBe('SECONDARY');
    expect(db.subscriptions).toHaveLength(1); // Not yet activated before Admin verifies

    const pendingPaymentId = submitRes.body.data.payment.id as string;

    // 5. Duplicate UTR claim rejected cleanly with 409
    const dupRes = await request(app)
      .post('/api/payments/upi/submit')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        planId: 'plan-upi-pro',
        utrNumber: '433798765432',
        upiAccountUsed: 'PRIMARY',
      });
    expect(dupRes.status).toBe(409);

    // 6. Staff notification bell alerts about Pending UTR verification
    const notifRes = await request(app)
      .get('/api/notifications?tzOffset=0')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(notifRes.status).toBe(200);
    expect(
      (notifRes.body.data as Array<{ title: string; message: string }>).some(
        (n) => n.title === 'Verify UPI Payment UTR' && n.message.includes('433798765432')
      )
    ).toBe(true);

    // 7. Cross-branch Admin cannot approve Branch A UPI claim (403)
    const crossApproveRes = await request(app)
      .post(`/api/payments/upi/${encodeURIComponent(pendingPaymentId)}/approve`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(crossApproveRes.status).toBe(403);

    // 8. Branch A Admin approves -> extends subscription, generates GST invoice, serves PDF receipt, and is idempotent
    const approveRes = await request(app)
      .post(`/api/payments/upi/${encodeURIComponent(pendingPaymentId)}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.alreadyCaptured).toBe(false);
    expect(approveRes.body.data.payment.status).toBe('CAPTURED');
    expect(approveRes.body.data.invoice.invoiceNumber).toMatch(/^INV-BR001-/);
    expect(db.subscriptions).toHaveLength(2);

    const repeatApproveRes = await request(app)
      .post(`/api/payments/upi/${encodeURIComponent(pendingPaymentId)}/approve`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(repeatApproveRes.status).toBe(200);
    expect(repeatApproveRes.body.data.alreadyCaptured).toBe(true);
    expect(db.subscriptions).toHaveLength(2);

    const pdfRes = await request(app)
      .get(`/api/payments/renewal/${encodeURIComponent(token)}/receipt/${encodeURIComponent(pendingPaymentId)}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdfRes.status).toBe(200);
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('allows admin to reject an unmatched UTR claim cleanly', async () => {
    const submitRes = await request(app)
      .post('/api/payments/upi/submit')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        planId: 'plan-upi-pro',
        utrNumber: '998877665544',
        upiAccountUsed: 'PRIMARY',
      });
    expect(submitRes.status).toBe(201);
    const payId = submitRes.body.data.payment.id as string;

    const rejectRes = await request(app)
      .post(`/api/payments/upi/${encodeURIComponent(payId)}/reject`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ reason: 'Amount did not match Bank Statement' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('FAILED');
    expect(rejectRes.body.data.rejectionReason).toBe('Amount did not match Bank Statement');
    expect(db.subscriptions).toHaveLength(1);
  });
});
