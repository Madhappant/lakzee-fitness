import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_API_ORIGIN,
  loginAsAdmin,
  navigateToMembers,
  resetE2EBackend,
} from './support/helpers';

test.describe('Trainer Management, PT Session Tracking & Monthly Commission Engine', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('creates HYBRID trainer, assigns 10-session PT package to Aarav, logs 7 sessions triggering Yellow low-session alert, verifies Member Overview PT badge & ₹18,400 commission + PAID lock across 375/768/1440 viewports', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await loginAsAdmin(page);

    // Navigate directly to /admin/trainers (handles both desktop sidebar and mobile menu seamlessly)
    await page.goto('/admin/trainers');
    await expect(page.getByRole('heading', { name: /Trainers & Personal Training/i })).toBeVisible();

    // Verify 375px / 768px / 1440px zero overflow on /admin/trainers
    const originalViewport = page.viewportSize();
    for (const vp of [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      const ok = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1
      );
      expect(ok).toBe(true);
    }
    if (originalViewport) {
      await page.setViewportSize(originalViewport);
    }

    // Create HYBRID trainer: Rs 15,000 base + 20% PT + Rs 200/session
    await page.getByRole('button', { name: /Add Trainer/i }).click();
    const formDialog = page.getByRole('dialog', { name: /Add New Trainer/i });
    await expect(formDialog).toBeVisible();

    await formDialog.locator('#trainer-name').fill('Coach Vikram Rao');
    await formDialog.locator('#trainer-phone').fill('+919876543210');
    await formDialog.locator('#trainer-cert').fill('NSCA-CSCS');
    await formDialog.locator('#trainer-base-salary').fill('15000');
    await formDialog.getByRole('button', { name: 'Hybrid', exact: true }).click();
    await formDialog.locator('#trainer-commission-rate').fill('20');
    await formDialog.locator('#trainer-hybrid-session-rate').fill('200');
    await formDialog.getByRole('button', { name: /Save Trainer/i }).click();
    await expect(formDialog).toBeHidden();

    // Confirm KPI Strip & Trainer Card
    await expect(page.getByTestId('kpi-active-trainers')).toHaveText('1');
    await expect(page.getByTestId('trainers-grid')).toContainText('Coach Vikram Rao');

    // Open Trainer Detail Drawer -> Assign 10-session PT Package (Rs 10,000) to Aarav One
    await page.getByRole('button', { name: /Manage \/ View Coach Vikram Rao/i }).click();
    const drawer = page.getByRole('dialog', { name: /Trainer details for Coach Vikram Rao/i });
    await expect(drawer).toBeVisible();

    await drawer.getByRole('button', { name: /\+ Assign Member/i }).click();
    const assignDialog = page.getByRole('dialog', { name: /Assign PT member to Coach Vikram Rao/i });
    await expect(assignDialog).toBeVisible();

    await assignDialog.locator('#pt-package-title').fill('10-Session Hybrid Prep');
    await assignDialog.locator('#pt-total-sessions').fill('10');
    await assignDialog.locator('#pt-package-fee').fill('10000');
    await assignDialog.getByRole('button', { name: /Assign PT Package/i }).click();
    await expect(assignDialog).toBeHidden();

    // Log 7 sessions -> 3 sessions left triggers Yellow warning badge
    const clientsList = drawer.getByTestId('trainer-assigned-members-list');
    await expect(clientsList).toContainText('Aarav One');
    await expect(clientsList).toContainText('10 left');

    const logBtn = drawer.getByRole('button', { name: /Log session for Aarav One/i });
    for (let i = 1; i <= 7; i++) {
      await logBtn.click();
      await expect(clientsList).toContainText(`${i} / 10 sessions`);
    }

    await expect(clientsList).toContainText('3 left');
    // Assert Yellow (#FACC15) warning ink is rendered on 3 remaining badge
    const lowBadge = clientsList.locator('span', { hasText: '3 left' }).first();
    await expect(lowBadge).toHaveCSS('color', 'rgb(250, 204, 21)');

    // Check Session History Tab shows logged sessions
    await drawer.getByRole('tab', { name: /Session History/i }).click();
    await expect(drawer.getByTestId('trainer-session-history-list')).toContainText('10-Session Hybrid Prep');

    // Check Commissions Tab: 15,000 base + (20% of 10,000 = 2,000) + (7 * 200 = 1,400) = 18,400 PENDING (Red)
    await drawer.getByRole('tab', { name: /Commissions/i }).click();
    const commTab = drawer.getByTestId('trainer-commissions-tab');
    await expect(commTab).toContainText('7 sessions');
    await expect(commTab).toContainText('3,400');
    await expect(drawer.getByTestId('trainer-total-payable')).toContainText('18,400');
    await expect(drawer.getByTestId('trainer-payout-status-badge')).toContainText('PENDING');
    await expect(drawer.getByTestId('trainer-payout-status-badge')).toHaveCSS('color', 'rgb(239, 68, 68)');

    // Mark as Paid -> Status turns Green PAID and Pending KPI clears to ₹0
    await drawer.getByRole('button', { name: /Mark as Paid/i }).click();
    await expect(drawer.getByTestId('trainer-payout-status-badge')).toContainText('PAID');
    await expect(drawer.getByTestId('trainer-payout-status-badge')).toHaveCSS('color', 'rgb(34, 197, 94)');

    await drawer.getByRole('button', { name: /Close trainer details drawer/i }).click();
    await expect(page.getByTestId('kpi-pending-commissions')).toContainText('₹0');

    // Verify Member Profile Overview displays Assigned Trainer & 3 / 10 left PT badge
    await navigateToMembers(page);
    await expect(page.getByText('Aarav One')).toBeVisible();
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const memberDrawer = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    const ptOverviewCard = memberDrawer.getByTestId('member-overview-pt-card');
    await expect(ptOverviewCard).toBeVisible();
    await expect(ptOverviewCard).toContainText('Coach Vikram Rao');
    await expect(ptOverviewCard).toContainText('3 / 10 left');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Verify cross-branch 403 isolation when assigning a Branch 2 member
    const trainersRes = await page.request.get(`${E2E_API_ORIGIN}/api/trainers`, {
      headers: {
        Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('lakzee_token'))}`,
      },
    });
    const trainersJson = (await trainersRes.json()) as {
      data: { trainers: Array<{ id: string }> };
    };
    const branch1TrainerId = trainersJson.data.trainers[0].id;
    const token = await page.evaluate(() => localStorage.getItem('lakzee_token'));

    const crossAssignRes = await page.request.post(
      `${E2E_API_ORIGIN}/api/trainers/${branch1TrainerId}/assign`,
      {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          memberId: 'member-branch2-001',
          packageTitle: 'Cross Branch Leak',
          totalSessions: 5,
          packageFeeInPaise: 500000,
          expiryDate: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        },
      }
    );
    expect(crossAssignRes.status()).toBe(403);
  });
});
