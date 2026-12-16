import { expect, test } from '@playwright/test';
import {
  E2E_API_ORIGIN,
  attachBrowserErrorCollector,
  loginAsAdmin,
  resetE2EBackend,
} from './support/helpers';

test.describe('Membership Plan Active & Inactive Visibility Control', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('lets Admin manage Active and Inactive plans while hiding Inactive plans from Members', async ({
    page,
    browser,
    request,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);
    await loginAsAdmin(page);

    await page.goto('/admin/plans');
    await expect(page.getByRole('heading', { name: 'Membership Plans', level: 1 })).toBeVisible();
    await expect(page.getByRole('tab', { name: /All Plans/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Active/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Inactive/i })).toBeVisible();

    // 1. Create a new plan initially marked Inactive
    await page.getByRole('button', { name: 'Create new membership plan' }).click();
    await expect(page.getByRole('heading', { name: 'Create Plan' })).toBeVisible();
    await page.locator('#plan-name-input').fill('Weekend Pass Promo');
    await page.locator('#plan-desc-input').fill('Limited weekend access pass');
    await page.locator('#plan-price-input').fill('499');
    await page.locator('#plan-duration-input').fill('15');
    await page.getByRole('radio', { name: 'Inactive', exact: true }).click();
    await page.getByRole('button', { name: 'Save Plan' }).click();

    await expect(page.getByRole('heading', { name: 'Weekend Pass Promo' })).toBeVisible();
    await expect(page.getByText('Hidden from members & renewals').first()).toBeVisible();

    // Filter tabs accurately reflect Inactive vs Active plans
    await page.getByRole('tab', { name: /^Inactive/i }).click();
    await expect(page.getByRole('heading', { name: 'Weekend Pass Promo' })).toBeVisible();
    await page.getByRole('tab', { name: /^Active/i }).click();
    await expect(page.getByRole('heading', { name: 'Weekend Pass Promo' })).toHaveCount(0);
    await page.getByRole('tab', { name: /All Plans/i }).click();

    // Check responsive viewport stability (375px mobile & 1366px desktop)
    const originalViewport = page.viewportSize();
    for (const vp of [
      { width: 375, height: 812 },
      { width: 1366, height: 860 },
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

    // 2. Public / member API strictly hides Inactive plan
    const publicPlansRes = await request.get(`${E2E_API_ORIGIN}/api/plans`);
    expect(publicPlansRes.ok()).toBeTruthy();
    const publicPlansBody = await publicPlansRes.json();
    expect(
      publicPlansBody.data.some((p: { name: string }) => p.name === 'Weekend Pass Promo')
    ).toBe(false);

    // 3. Member session on /renew cannot see the Inactive plan
    const memberCtx = await browser.newContext();
    const memberPage = await memberCtx.newPage();
    try {
      await memberPage.goto('/login');
      await memberPage.locator('#login-email').fill('aarav.001@lakzee.test');
      await memberPage.locator('#login-password').fill('TestPass!2026');
      await memberPage.getByRole('button', { name: /Enter Studio/i }).click();
      await memberPage.waitForURL('**/member**');

      await memberPage.goto('/renew');
      await expect(memberPage.getByText('Pro Strength').first()).toBeVisible();
      await expect(memberPage.getByText('Weekend Pass Promo')).toHaveCount(0);

      // 4. Admin switches the plan to Active -> Member immediately sees it on /renew
      await page.getByRole('button', { name: 'Set Weekend Pass Promo plan Active' }).click();
      await expect(page.getByRole('button', { name: 'Set Weekend Pass Promo plan Inactive' })).toBeVisible();

      await memberPage.reload();
      await expect(memberPage.getByText('Weekend Pass Promo').first()).toBeVisible();

      // 5. Admin toggles it back to Inactive -> hidden from Member again
      await page.getByRole('button', { name: 'Set Weekend Pass Promo plan Inactive' }).click();
      await expect(page.getByRole('button', { name: 'Set Weekend Pass Promo plan Active' })).toBeVisible();

      await memberPage.reload();
      await expect(memberPage.getByText('Pro Strength').first()).toBeVisible();
      await expect(memberPage.getByText('Weekend Pass Promo')).toHaveCount(0);
    } finally {
      await memberCtx.close();
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
