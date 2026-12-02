import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_ADMIN_EMAIL,
  E2E_ADMIN_PASS,
  E2E_API_ORIGIN,
  resetE2EBackend,
} from './support/helpers';

test.describe('Attendance Reliability & Render Performance Optimizations', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('loads optimized WebP hero on /login without duplicate mount waterfall and completes datalist/QR Attendance flows cleanly', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page, {
      ignoreFailedStatuses: [400],
    });

    await page.addInitScript(() => {
      const mockStream = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#111111';
          ctx.fillRect(0, 0, 128, 128);
        }
        return canvas.captureStream(5);
      };
      if (navigator.mediaDevices) {
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
          configurable: true,
          value: async () => mockStream(),
        });
        Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
          configurable: true,
          value: async () => [
            { deviceId: 'mock-cam-1', kind: 'videoinput', label: 'Mock Studio Camera', groupId: 'g1' },
          ],
        });
      }
    });

    let dashboardCalls = 0;

    page.on('response', async (res) => {
      const url = res.url();
      if (url.includes('/api/dashboard/stats') && res.request().method() === 'GET') {
        dashboardCalls += 1;
      }
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    const heroInfo = await page.evaluate(async () => {
      const img = document.querySelector('img[alt*="Obsidian"]') as HTMLImageElement | null;
      if (!img) return null;
      if (!img.complete) {
        await new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      }
      return { src: img.getAttribute('src') || '', currentSrc: img.currentSrc || '' };
    });
    expect(heroInfo).toBeTruthy();
    expect(`${heroInfo?.src} ${heroInfo?.currentSrc}`).toContain('gym-hero.webp');

    await page.locator('#login-email').fill(E2E_ADMIN_EMAIL);
    await page.locator('#login-password').fill(E2E_ADMIN_PASS);
    await page.getByRole('button', { name: /Enter Studio/i }).click();
    await page.waitForURL('**/admin/dashboard');
    await expect(page.getByRole('heading', { name: 'Admin Dashboard' })).toBeVisible();

    // Avoids duplicate dashboard mount waterfall right after login redirect
    expect(dashboardCalls).toBeLessThanOrEqual(2);

    // Navigate to Attendance page & verify 375/768/1440 zero horizontal overflow
    await page.goto('/admin/attendance');
    await expect(page.getByRole('heading', { name: 'Daily Attendance', level: 1 })).toBeVisible();

    const originalVp = page.viewportSize();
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
    if (originalVp) {
      await page.setViewportSize(originalVp);
    }

    // Initial seeded attendance shows Aarav One (001) already active (count = 1)
    await expect(page.getByTestId('attendance-today-count')).toHaveText('1');

    // 1. Datalist selection ("002 - Meera Two") checks in seamlessly via /api/attendance/manual -> count jumps 1 -> 2 immediately
    const checkInInput = page.getByLabel('Member ID, QR token, or name for check-in');
    await checkInInput.fill('002 - Meera Two');
    await page.getByRole('button', { name: 'Check In', exact: true }).click();

    await expect(page.getByTestId('attendance-status-toast')).toContainText(/Checked in Meera Two/i);
    await expect(page.getByTestId('attendance-today-count')).toHaveText('2');
    await expect(page.locator('tbody')).toContainText('Meera Two');
    await expect(page.locator('tbody')).toContainText('002');

    // 2. Duplicate check-in within active window shows clear error without crashing page
    await checkInInput.fill('002');
    await page.getByRole('button', { name: 'Check In', exact: true }).click();
    await expect(page.getByTestId('attendance-status-toast')).toContainText(/already checked in/i);

    // 3. Single-camera mutex: opening Check-out scanner automatically closes Check-in scanner
    const scanButtons = page.getByRole('button', { name: /Scan QR/i });
    await scanButtons.nth(0).click();
    await expect(page.getByRole('button', { name: /Close Camera/i })).toHaveCount(1);

    await page.getByRole('button', { name: /Scan QR/i }).first().click();
    await expect(page.getByRole('button', { name: /Close Camera/i })).toHaveCount(1);
    await page.getByRole('button', { name: /Close Camera/i }).first().click();
    await expect(page.getByRole('button', { name: /Close Camera/i })).toHaveCount(0);

    // 4. Datalist Check-Out ("002 - Meera Two") updates Today's Feed cleanly & persists across reload
    const checkOutInput = page.getByLabel('Member ID, QR token, or name for check-out');
    await checkOutInput.fill('002 - Meera Two');
    await page.getByRole('button', { name: 'Check Out', exact: true }).click();

    await expect(page.getByTestId('attendance-status-toast')).toContainText(/Checked out Meera Two/i);
    await expect(page.locator('tbody')).toContainText('Checked Out');

    await page.reload();
    await expect(page.getByTestId('attendance-today-count')).toHaveText('2');
    await expect(page.locator('tbody')).toContainText('Checked Out');

    // 5. Verify QR scan API endpoint accepts JSON/token QR payloads cleanly
    const token = await page.evaluate(() => localStorage.getItem('lakzee_token'));
    const qrScanRes = await page.request.post(`${E2E_API_ORIGIN}/api/attendance/scan`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { qrToken: '{"qrCode":"LAKZEE-QR-002"}' },
    });
    expect(qrScanRes.status()).toBe(201);

    const todayApiRes = await page.request.get(`${E2E_API_ORIGIN}/api/attendance/today`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(todayApiRes.status()).toBe(200);
    const todayJson = (await todayApiRes.json()) as { data: unknown[] };
    expect(todayJson.data).toHaveLength(3);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
