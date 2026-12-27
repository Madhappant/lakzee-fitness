import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_ADMIN_PASS,
  resetE2EBackend,
} from './support/helpers';

test.describe('Rest Timer & Sound Alarm Suite (Clean-Room openGym Parity)', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('starts rest timer from live workout, configures alarm sound presets, tests custom duration & countdown to Ready overtime', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await page.goto('/login');
    await page.locator('#login-email').fill('aarav.001@lakzee.test');
    await page.locator('#login-password').fill(E2E_ADMIN_PASS);
    await page.getByRole('button', { name: /Enter Studio/i }).click();
    await page.waitForURL('**/member/dashboard');

    // Start Push Starter Plan and check off Set 1 to launch the rest timer
    await page.goto('/member/workout');
    await page.getByRole('button', { name: /Quick Start/i }).click();
    await expect(page.getByRole('dialog', { name: 'Quick Start Workout' })).toBeVisible();
    await page.getByRole('button', { name: /Push \(Starter PPL\)/i }).click();

    await page.getByLabel('Mark Barbell Bench Press set 1 complete').click();

    // Tappable clock face opens inline duration + alarm settings dialog
    const clockBtn = page.getByRole('button', { name: /Open timer duration and alarm settings/i });
    await expect(clockBtn).toBeVisible();
    await clockBtn.click();

    const dialog = page.getByRole('dialog', { name: /Rest timer duration and alarm settings/i });
    await expect(dialog).toBeVisible();

    // Switch sound preset and adjust volume slider, verifying persistence in localStorage
    await dialog.getByRole('button', { name: 'Gym Bell' }).click();
    await expect(dialog.getByRole('button', { name: 'Gym Bell' })).toHaveAttribute('aria-pressed', 'true');
    const volumeSlider = dialog.getByLabel('Alarm volume');
    await expect(volumeSlider).toHaveValue('35');
    await volumeSlider.fill('25');
    await expect(volumeSlider).toHaveValue('25');

    // Toggle 3-2-1 ticks off and back on, test alarm button
    await dialog.getByRole('button', { name: /3-2-1.*Ticks/i }).click();
    await expect(dialog.getByRole('button', { name: /3-2-1.*Ticks/i })).toHaveAttribute('aria-pressed', 'false');
    await dialog.getByRole('button', { name: /3-2-1.*Ticks/i }).click();
    await expect(dialog.getByText(/Audio: OK/i)).toBeVisible();
    await expect(dialog.getByText(/Alerts:/i)).toBeVisible();
    await dialog.getByRole('button', { name: /Test Alarm/i }).click();

    // Apply custom 5s duration so we verify live countdown -> Ready overtime
    await dialog.locator('#custom-rest-sec').fill('5');
    await dialog.getByRole('button', { name: /^Apply$/i }).click();
    await expect(dialog).toBeHidden();

    // Pause / Resume check
    await page.getByRole('button', { name: 'Pause timer' }).click();
    await expect(page.getByText('Paused')).toBeVisible();
    await page.getByRole('button', { name: 'Resume timer' }).click();

    // Wait for timer to hit zero and enter +00:XX Ready overtime state
    await expect(page.getByText(/Ready · Overtime/i)).toBeVisible({ timeout: 9000 });
    await expect(page.getByRole('button', { name: 'Dismiss' })).toBeVisible();

    // Verify preferences persisted across navigation to Profile
    const storedPrefs = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('lakzee_timer_prefs_v1') || '{}')
    );
    expect(storedPrefs.soundId).toBe('bell');
    expect(storedPrefs.soundEnabled).toBe(true);
    expect(storedPrefs.volume).toBe(0.25);

    // Dismiss cleanly
    await page.getByRole('button', { name: 'Dismiss' }).click();
    await expect(clockBtn).toBeHidden();

    // Profile exposes matching Alarm Sound selector
    await page.goto('/member/profile');
    await expect(page.getByRole('button', { name: /Gym Bell/i })).toHaveAttribute('aria-pressed', 'true');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('detects native Android AlarmManager bridge status and schedules/cancels rest alarms', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await page.addInitScript(() => {
      const calls: string[] = [];
      (window as unknown as Record<string, unknown>).__alarmCalls = calls;
      (window as unknown as Record<string, unknown>).LakzeeNativeBridge = {
        getAlarmStatus: () =>
          JSON.stringify({
            platform: 'android',
            backend: 'alarm-manager',
            notifications: 'granted',
            exactAlarm: 'denied',
            canSchedule: true,
          }),
        openExactAlarmSettings: () => {
          calls.push('openExactAlarmSettings');
        },
        scheduleRestAlarm: (triggerAtMs: number) => {
          calls.push(`schedule:${triggerAtMs > Date.now()}`);
          return true;
        },
        cancelRestAlarm: () => {
          calls.push('cancel');
        },
      };
    });

    await page.goto('/login');
    await page.locator('#login-email').fill('aarav.001@lakzee.test');
    await page.locator('#login-password').fill(E2E_ADMIN_PASS);
    await page.getByRole('button', { name: /Enter Studio/i }).click();
    await page.waitForURL('**/member/dashboard');

    await page.goto('/member/workout');
    await page.getByRole('button', { name: /Quick Start/i }).click();
    await page.getByRole('button', { name: /Push \(Starter PPL\)/i }).click();
    await page.getByLabel('Mark Barbell Bench Press set 1 complete').click();

    await page.getByRole('button', { name: /Open timer duration and alarm settings/i }).click();
    const dialog = page.getByRole('dialog', { name: /Rest timer duration and alarm settings/i });
    await expect(dialog.getByText(/APK AlarmManager/i)).toBeVisible();
    await expect(dialog.getByText(/Exact: Off/i)).toBeVisible();
    await dialog.getByRole('button', { name: /Exact Alarm/i }).click();

    await page.getByRole('button', { name: 'Skip' }).last().click();

    const recorded = await page.evaluate(
      () => (window as unknown as { __alarmCalls: string[] }).__alarmCalls
    );
    expect(recorded.some((c) => c === 'schedule:true')).toBe(true);
    expect(recorded).toContain('openExactAlarmSettings');
    expect(recorded).toContain('cancel');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
