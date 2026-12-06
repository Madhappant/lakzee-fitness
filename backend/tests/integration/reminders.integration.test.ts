import '../setup';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryPrismaDatabase } from '../factories/in-memory-db.factory';
import { buildMemberPair } from '../factories/member.factory';
import {
  buildAdminUser,
  buildSuperAdminUser,
  DEFAULT_TEST_PASSWORD,
} from '../factories/user.factory';
import { NotificationService } from '../../src/services/notification.service';
import { NotificationRepository } from '../../src/repositories/notification.repository';
import { PermanentDeliveryError } from '../../src/services/notifications/retry';

describe('Automated Expiry Reminders: Idempotency, Opt-Out, Retries, Multi-Branch & Cron Security', () => {
  let app: any;
  let prisma: any;
  let memoryCache: any;
  const db = new InMemoryPrismaDatabase();
  let uninstallDb: (() => void) | null = null;
  let adminTokenA = '';
  let superToken = '';

  const seedReminderScenario = () => {
    const now = new Date();
    const daysFromNowUtc = (d: number) => new Date(now.getTime() + d * 86_400_000);

    const adminA = buildAdminUser({
      id: 'admin-branch-a',
      email: 'admin.a@lakzee.test',
      branchId: 'branch-a',
    });
    const superAdmin = buildSuperAdminUser({
      id: 'super-admin-1',
      email: 'owner.rem@lakzee.test',
      branchId: 'branch-a',
    });

    // Branch A member expiring in 3 days (opted IN, has WhatsApp + Email)
    const m3Days = buildMemberPair({
      userId: 'u-m3d',
      profileId: 'mp-m3d',
      branchId: 'branch-a',
      memberId: '001',
      firstName: 'Kiran',
      lastName: 'ThreeDays',
      email: 'kiran3d@lakzee.test',
      phone: '+919876543211',
    });
    m3Days.profile.whatsappNumber = '+919876543211';
    m3Days.profile.notificationsEnabled = true;

    // Branch A member expiring today (opted OUT!)
    const mOptOut = buildMemberPair({
      userId: 'u-optout',
      profileId: 'mp-optout',
      branchId: 'branch-a',
      memberId: '002',
      firstName: 'Sita',
      lastName: 'OptedOut',
      email: 'sita.optout@lakzee.test',
      phone: '+919876543212',
    });
    mOptOut.profile.whatsappNumber = '+919876543212';
    mOptOut.profile.notificationsEnabled = false;

    // Branch B member expiring in 7 days (strictly isolated from Branch A admin)
    const mBranchB = buildMemberPair({
      userId: 'u-brb',
      profileId: 'mp-brb',
      branchId: 'branch-b',
      memberId: '001',
      firstName: 'Vikram',
      lastName: 'BranchB',
      email: 'vikram.brb@lakzee.test',
      phone: '+919876543213',
    });
    mBranchB.profile.whatsappNumber = '+919876543213';
    mBranchB.profile.notificationsEnabled = true;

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
      users: [adminA, superAdmin, m3Days.user, mOptOut.user, mBranchB.user],
      memberProfiles: [m3Days.profile, mOptOut.profile, mBranchB.profile],
      plans: [
        {
          id: 'plan-a',
          branchId: 'branch-a',
          name: 'Quarterly Shred',
          description: null,
          price: 3999,
          durationDays: 90,
          gstPercentage: 18,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ],
      subscriptions: [
        {
          id: 'sub-3d',
          branchId: 'branch-a',
          memberId: 'mp-m3d',
          planId: 'plan-a',
          startDate: daysFromNowUtc(-87),
          endDate: daysFromNowUtc(3),
          status: 'ACTIVE',
          paymentStatus: 'PAID',
          paymentMethod: 'UPI',
          balanceAmount: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'sub-optout',
          branchId: 'branch-a',
          memberId: 'mp-optout',
          planId: 'plan-a',
          startDate: daysFromNowUtc(-30),
          endDate: now,
          status: 'ACTIVE',
          paymentStatus: 'PAID',
          paymentMethod: 'CASH',
          balanceAmount: 0,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'sub-brb',
          branchId: 'branch-b',
          memberId: 'mp-brb',
          planId: 'plan-a',
          startDate: daysFromNowUtc(-23),
          endDate: daysFromNowUtc(7),
          status: 'ACTIVE',
          paymentStatus: 'PAID',
          paymentMethod: 'UPI',
          balanceAmount: 0,
          createdAt: now,
          updatedAt: now,
        },
      ],
    });
  };

  beforeAll(async () => {
    process.env.DRY_RUN = 'true';
    process.env.CRON_SECRET = 'test-cron-secret-value';
    const [appModule, cacheModule] = await Promise.all([
      import('../../src/app'),
      import('../../src/utils/cache'),
    ]);
    app = appModule.default;
    prisma = appModule.prisma;
    memoryCache = cacheModule.memoryCache;
    uninstallDb = db.installOnto(prisma);
  });

  afterAll(() => {
    uninstallDb?.();
  });

  beforeEach(async () => {
    memoryCache.clear();
    seedReminderScenario();

    const [loginA, loginSuper] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'admin.a@lakzee.test', password: DEFAULT_TEST_PASSWORD }),
      request(app).post('/api/auth/login').send({ email: 'owner.rem@lakzee.test', password: DEFAULT_TEST_PASSWORD }),
    ]);
    adminTokenA = loginA.body.data.accessToken;
    superToken = loginSuper.body.data.accessToken;
  });

  it('guarantees zero duplicates across repeated cron executions, skips opted-out members, and requires valid X-Cron-Secret', async () => {
    // Missing/bad cron secret rejected
    const missingSecret = await request(app).post('/api/cron/expiry-reminders').send({ dryRun: true });
    expect(missingSecret.status).toBe(401);

    const wrongSecret = await request(app)
      .post('/api/cron/expiry-reminders')
      .set('X-Cron-Secret', 'wrong-secret')
      .send({ dryRun: true });
    expect(wrongSecret.status).toBe(403);

    // First cron trigger dispatches WHATSAPP + EMAIL for mp-m3d (3_DAYS) & mp-brb (7_DAYS) = 4 sent, skips opt-out = 1
    const firstRun = await request(app)
      .post('/api/cron/expiry-reminders')
      .set('X-Cron-Secret', 'test-cron-secret-value')
      .send({ dryRun: true });

    expect(firstRun.status).toBe(200);
    expect(firstRun.body.data.sent).toBe(4);
    expect(firstRun.body.data.skippedOptOut).toBe(1);
    expect(firstRun.body.data.skippedDuplicate).toBe(0);

    // Second immediate run -> strict DB unique idempotency sends 0 new messages
    const secondRun = await request(app)
      .post('/api/cron/expiry-reminders')
      .set('X-Cron-Secret', 'test-cron-secret-value')
      .send({ dryRun: true });

    expect(secondRun.status).toBe(200);
    expect(secondRun.body.data.sent).toBe(0);
    expect(secondRun.body.data.skippedDuplicate).toBe(4);
    expect(secondRun.body.data.skippedOptOut).toBe(1);
  });

  it('enforces branch isolation on reminder logs, manual send, and retry while logging FAILED -> SENT transitions', async () => {
    const customService = new NotificationService(new NotificationRepository(prisma));
    const failingWa = {
      providerName: 'mock-fail-wa',
      isConfigured: () => true,
      sendTemplateReminder: vi.fn().mockRejectedValue(new PermanentDeliveryError('Template rejected', 400)),
    };
    const healthyEmail = {
      providerName: 'mock-ok-email',
      isConfigured: () => true,
      sendReminderEmail: vi.fn().mockResolvedValue({
        status: 'SENT' as const,
        provider: 'mock-ok-email',
        providerMessageId: 'msg-ok-1',
      }),
    };

    // Execute batch with failing WhatsApp adapter
    const batch = await customService.runExpiryReminderBatch({
      branchId: 'branch-a',
      batchDelayMs: 0,
      whatsappAdapter: failingWa,
      emailAdapter: healthyEmail,
    });
    expect(batch.failed).toBe(1);
    expect(batch.sent).toBe(1);

    // Branch A admin sees only Branch A logs and can trigger manual retry on the FAILED entry
    const logsResA = await request(app)
      .get('/api/notifications/logs')
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(logsResA.status).toBe(200);
    expect(logsResA.body.data.length).toBe(2);
    const failedEntry = logsResA.body.data.find((l: any) => l.status === 'FAILED');
    expect(failedEntry).toBeDefined();

    // Retry failed log via API (uses DRY_RUN=true healthy adapter -> becomes SENT)
    const retryRes = await request(app)
      .post(`/api/notifications/logs/${failedEntry.id}/retry`)
      .set('Authorization', `Bearer ${adminTokenA}`)
      .send({ dryRun: true });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.status).toBe('SENT');

    // Manual send to opted-out member in Branch A returns 400
    const optOutSend = await request(app)
      .post('/api/notifications/send')
      .set('Authorization', `Bearer ${adminTokenA}`)
      .send({ memberId: 'mp-optout', dryRun: true });
    expect(optOutSend.status).toBe(400);

    // Cross-branch isolation: Branch A admin blocked 403 when targeting Branch B member
    const crossBranchSend = await request(app)
      .post('/api/notifications/send')
      .set('Authorization', `Bearer ${adminTokenA}`)
      .send({ memberId: 'mp-brb', dryRun: true });
    expect(crossBranchSend.status).toBe(403);

    // SUPER_ADMIN can disable WhatsApp reminders exclusively for Branch B via Settings
    const disableBrB = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${superToken}`)
      .set('X-Branch-Id', 'branch-b')
      .send({
        whatsappRemindersEnabled: false,
        emailRemindersEnabled: true,
        reminderMilestones: '7,1,0',
      });
    expect(disableBrB.status).toBe(200);
    expect(disableBrB.body.data.whatsappRemindersEnabled).toBe(false);

    // Triggering batch globally respects Branch B disabled WhatsApp (sends Email only for Branch B!)
    const superRun = await request(app)
      .post('/api/notifications/run')
      .set('Authorization', `Bearer ${superToken}`)
      .set('X-Branch-Id', 'branch-b')
      .send({ dryRun: true });
    expect(superRun.status).toBe(200);
    expect(superRun.body.data.sent).toBe(1);
    expect(superRun.body.data.skippedChannelDisabled).toBe(1);
  });

  it('skips unconfigured WhatsApp Cloud API cleanly without FAILED logs and supports manual wa.me reminder link & config cleanup', async () => {
    const customService = new NotificationService(new NotificationRepository(prisma));
    const unconfiguredWa = {
      providerName: 'meta-cloud-api',
      isConfigured: () => false,
      sendTemplateReminder: vi.fn(),
    };
    const healthyEmail = {
      providerName: 'mock-ok-email',
      isConfigured: () => true,
      sendReminderEmail: vi.fn().mockResolvedValue({
        status: 'SENT' as const,
        provider: 'mock-ok-email',
        providerMessageId: 'msg-email-only-1',
      }),
    };

    const batch = await customService.runExpiryReminderBatch({
      branchId: 'branch-a',
      batchDelayMs: 0,
      whatsappAdapter: unconfiguredWa,
      emailAdapter: healthyEmail,
    });
    expect(batch.sent).toBe(1);
    expect(batch.failed).toBe(0);
    expect(unconfiguredWa.sendTemplateReminder).not.toHaveBeenCalled();

    const logsRes = await request(app)
      .get('/api/notifications/logs')
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.meta.channels.whatsappAutoConfigured).toBe(false);

    const waLog = logsRes.body.data.find((l: any) => l.channel === 'WHATSAPP');
    expect(waLog.status).toBe('SKIPPED');

    // Manual wa.me link marks the log SENT and generates personalized renewal URL
    const waLinkRes = await request(app)
      .post(`/api/notifications/logs/${waLog.id}/whatsapp-link`)
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(waLinkRes.status).toBe(200);
    expect(waLinkRes.body.data.waUrl).toContain('https://wa.me/919876543211?text=');
    expect(waLinkRes.body.data.status).toBe('SENT');

    // Legacy FAILED unconfigured logs can be resolved to SKIPPED without touching genuine failures
    db.notificationLogs.push(
      {
        id: 'nlog-legacy-unconfigured',
        branchId: 'branch-a',
        memberId: 'mp-m3d',
        channel: 'WHATSAPP',
        milestone: '1_DAY',
        cycleExpiryDate: new Date(),
        status: 'FAILED',
        errorMessage: 'WhatsApp Cloud API credentials (WHATSAPP_PHONE_NUMBER_ID / WHATSAPP_ACCESS_TOKEN) are not configured.',
        sentAt: new Date(),
      },
      {
        id: 'nlog-real-failure',
        branchId: 'branch-a',
        memberId: 'mp-optout',
        channel: 'EMAIL',
        milestone: '7_DAYS',
        cycleExpiryDate: new Date(),
        status: 'FAILED',
        errorMessage: 'Recipient mailbox bounced (550)',
        sentAt: new Date(),
      }
    );

    const resolveRes = await request(app)
      .post('/api/notifications/logs/resolve-unconfigured')
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.resolvedCount).toBe(1);

    const legacyUpdated = db.notificationLogs.find((l) => l.id === 'nlog-legacy-unconfigured');
    const realFailureUntouched = db.notificationLogs.find((l) => l.id === 'nlog-real-failure');
    expect(legacyUpdated?.status).toBe('SKIPPED');
    expect(realFailureUntouched?.status).toBe('FAILED');
  });

  it('sendManualReminder returns wa.me template URL for logged-in Admin, logs SENT cleanly without Meta Cloud API, and overwrites dry-run rows on live run', async () => {
    const customService = new NotificationService(new NotificationRepository(prisma));
    const unconfiguredWa = {
      providerName: 'meta-cloud-api',
      isConfigured: () => false,
      sendTemplateReminder: vi.fn(),
    };
    const healthyEmail = {
      providerName: 'mock-ok-email',
      isConfigured: () => true,
      sendReminderEmail: vi.fn().mockResolvedValue({
        status: 'SENT' as const,
        provider: 'mock-ok-email',
        providerMessageId: 'msg-email-live-1',
      }),
    };

    // Seed a prior dry-run sweep log — live send must NOT be blocked by it
    await customService.runExpiryReminderBatch({
      branchId: 'branch-a',
      batchDelayMs: 0,
      dryRun: true,
    });
    expect(db.notificationLogs.some((l) => String(l.providerMessageId).startsWith('dry-'))).toBe(true);

    // Manual send from Admin Members page -> logs WA SENT (wa-me-manual), sends Email quietly, returns wa.me URL
    const manualRes = await customService.sendManualReminder({
      memberId: 'mp-m3d',
      dryRun: false,
      whatsappAdapter: unconfiguredWa,
      emailAdapter: healthyEmail,
    });

    expect(manualRes.whatsappUrl).toContain('https://wa.me/919876543211?text=');
    expect(manualRes.mailtoUrl).toContain('mailto:kiran3d%40lakzee.test?subject=');
    expect(decodeURIComponent(manualRes.whatsappUrl!)).toContain('Quarterly Shred');
    expect(manualRes.results.find((r) => r.channel === 'WHATSAPP')?.status).toBe('SENT');
    expect(manualRes.results.find((r) => r.channel === 'EMAIL')?.status).toBe('SENT');
    expect(healthyEmail.sendReminderEmail).toHaveBeenCalledTimes(1);
    expect(unconfiguredWa.sendTemplateReminder).not.toHaveBeenCalled();

    const updatedWaRow = db.notificationLogs.find(
      (l) => l.memberId === 'mp-m3d' && l.channel === 'WHATSAPP'
    );
    expect(updatedWaRow?.status).toBe('SENT');
    expect(updatedWaRow?.providerMessageId).toBe('wa-me-manual');
  });

  it('allows unconfigured SKIPPED email logs to recover once configured and exposes manual mailto: link endpoint', async () => {
    const customService = new NotificationService(new NotificationRepository(prisma));
    const unconfiguredEmail = {
      providerName: 'smtp-nodemailer',
      isConfigured: () => false,
      sendReminderEmail: vi.fn(),
    };
    const healthyEmail = {
      providerName: 'google-apps-script',
      isConfigured: () => true,
      sendReminderEmail: vi.fn().mockResolvedValue({
        status: 'SENT' as const,
        provider: 'google-apps-script',
        providerMessageId: 'gas-recovered-1',
      }),
    };
    const unconfiguredWa = {
      providerName: 'meta-cloud-api',
      isConfigured: () => false,
      sendTemplateReminder: vi.fn(),
    };

    const initial = await customService.runExpiryReminderBatch({
      branchId: 'branch-a',
      batchDelayMs: 0,
      whatsappAdapter: unconfiguredWa,
      emailAdapter: unconfiguredEmail,
    });
    expect(initial.sent).toBe(0);

    const emailLog = db.notificationLogs.find(
      (l) => l.memberId === 'mp-m3d' && l.channel === 'EMAIL'
    );
    expect(emailLog?.status).toBe('SKIPPED');

    // Calling /logs/:id/email-link builds pre-filled mailto: and marks SENT (mailto-manual)
    const emailLinkRes = await request(app)
      .post(`/api/notifications/logs/${emailLog!.id}/email-link`)
      .set('Authorization', `Bearer ${adminTokenA}`);
    expect(emailLinkRes.status).toBe(200);
    expect(emailLinkRes.body.data.mailtoUrl).toContain('mailto:kiran3d%40lakzee.test?subject=');
    expect(emailLinkRes.body.data.status).toBe('SENT');

    // Reset log back to unconfigured SKIPPED and verify configured batch automatically upgrades it to SENT
    emailLog!.status = 'SKIPPED';
    emailLog!.providerMessageId = null;
    emailLog!.errorMessage = 'Automated Email provider not configured on server';

    const recovered = await customService.runExpiryReminderBatch({
      branchId: 'branch-a',
      batchDelayMs: 0,
      whatsappAdapter: unconfiguredWa,
      emailAdapter: healthyEmail,
    });
    expect(recovered.sent).toBe(1);
    expect(healthyEmail.sendReminderEmail).toHaveBeenCalledTimes(1);
    expect(emailLog!.status).toBe('SENT');
    expect(emailLog!.providerMessageId).toBe('gas-recovered-1');
  });
});
