import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_ADMIN_PASS,
  resetE2EBackend,
} from './support/helpers';

test.describe('Wave 1 Persistent Live Workout Sessions & PR Tracking', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('member quick-starts a workout, survives reload via draft recovery, saves to DB, and records PRs', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    // Login as member Aarav One
    await page.goto('/login');
    await page.locator('#login-email').fill('aarav.001@lakzee.test');
    await page.locator('#login-password').fill(E2E_ADMIN_PASS);
    await page.getByRole('button', { name: /Enter Studio/i }).click();
    await page.waitForURL('**/member/dashboard');

    await page.goto('/member/workout');
    await expect(page.getByRole('button', { name: /Quick Start/i })).toBeVisible();

    // Quick start Push Starter Plan
    await page.getByRole('button', { name: /Quick Start/i }).click();
    await expect(page.getByRole('dialog', { name: 'Quick Start Workout' })).toBeVisible();
    await page.getByRole('button', { name: /Push \(Starter PPL\)/i }).click();

    // Log weight & reps on first exercise set 1 and mark complete
    const firstWeight = page.getByLabel('Weight for Barbell Bench Press set 1');
    await expect(firstWeight).toBeVisible();
    await firstWeight.fill('80');
    await page.getByLabel('Mark Barbell Bench Press set 1 complete').click();
    await expect(page.getByText(/1\/15 sets/i)).toBeVisible();

    // Reload mid-workout -> unfinished draft banner recovers automatically
    await page.reload();
    await expect(page.getByText('Unfinished Session Saved')).toBeVisible();
    await page.getByRole('button', { name: /Resume Workout/i }).click();
    await expect(page.getByLabel('Weight for Barbell Bench Press set 1')).toHaveValue('80');

    // Finish & save workout session
    await page.getByRole('button', { name: /^Finish$/i }).click();
    await expect(page.getByRole('dialog', { name: 'Finish and Save Workout' })).toBeVisible();
    await page.getByLabel('Session Notes (optional)').fill('Strong barbell press day');
    await page.getByRole('button', { name: /^Save Workout$/i }).click();
    await expect(page.getByRole('dialog', { name: 'Finish and Save Workout' })).toBeHidden();

    // Redirects to History tab showing persisted session & PR badge
    await expect(page.getByText('Push (Starter PPL)').first()).toBeVisible();
    await expect(page.getByText('Strong barbell press day')).toBeVisible();

    // Switch to PRs tab and verify Barbell Bench Press PR is stored
    await page.getByRole('button', { name: /^PRs \(/i }).click();
    await expect(page.getByText('Barbell Bench Press')).toBeVisible();
    await expect(page.getByText('80 kg').first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
