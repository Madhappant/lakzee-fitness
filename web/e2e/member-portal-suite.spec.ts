import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_ADMIN_PASS,
  resetE2EBackend,
} from './support/helpers';

test.describe('v1.2.0 Member Portal Suite (Home, Train, Progress, Routines & Journal)', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('member creates routine, logs body weight, writes journal note, and views Progress & Today Home', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await page.goto('/login');
    await page.locator('#login-email').fill('aarav.001@lakzee.test');
    await page.locator('#login-password').fill(E2E_ADMIN_PASS);
    await page.getByRole('button', { name: /Enter Studio/i }).click();
    await page.waitForURL('**/member/dashboard');

    await expect(page.getByText('This week')).toBeVisible();
    await expect(page.getByText('Studio Check-In Pass')).toBeVisible();

    // Routines tab: create colored routine
    await page.goto('/member/workout?tab=routines');
    await page.getByRole('button', { name: /New Routine/i }).click();
    await page.locator('#rt-title').fill('Upper Power');
    await page.getByRole('button', { name: /Save Routine/i }).click();
    await expect(page.getByText('Upper Power').first()).toBeVisible();

    // Home shows the newly created routine
    await page.goto('/member/dashboard');
    await expect(page.getByText('Upper Power').first()).toBeVisible();

    // Progress Hub: log weight
    await page.goto('/member/progress');
    await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
    await page.getByRole('button', { name: /Log Weight/i }).click();
    await page.locator('#self-weight').fill('75.5');
    await page.getByRole('button', { name: /Save Measurement/i }).click();
    await expect(page.getByText('75.5').first()).toBeVisible();

    // Journal: create note
    await page.goto('/member/journal');
    await page.getByRole('button', { name: /New Note/i }).click();
    await page.getByPlaceholder('Note title').fill('Solid recovery');
    await page.getByPlaceholder(/Write training cues/i).fill('8h sleep, shoulders felt fresh.');
    await page.getByRole('button', { name: /Save Note/i }).click();
    await expect(page.getByText('Solid recovery')).toBeVisible();

    // Tap to Train page loads anatomy map
    await page.goto('/member/train');
    await expect(page.getByRole('heading', { name: 'Choose Your Focus' })).toBeVisible();
    await page.getByRole('button', { name: /Warm-up/i }).click();
    await page.waitForURL('**/member/workout');
    await expect(page.getByText('Warm-up & Mobility').first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
