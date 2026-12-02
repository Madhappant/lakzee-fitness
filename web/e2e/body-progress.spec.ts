import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_API_ORIGIN,
  loginAsAdmin,
  navigateToMembers,
  resetE2EBackend,
} from './support/helpers';

test.describe('Member Body Progress Tracker, Charts & Multi-Viewport Analytics', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('logs 3 dated entries, computes delta math & BMI, renders interactive charts, verifies 375/768/1440 viewports, and enforces cross-branch 403', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await loginAsAdmin(page);
    await navigateToMembers(page);
    await expect(page.getByText('Aarav One')).toBeVisible();

    // Open Aarav One's Member Profile Drawer and navigate to "Body Progress" tab
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const drawer = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    await expect(drawer).toBeVisible();

    await drawer.getByRole('tab', { name: /Body Progress/i }).click();
    await expect(drawer.getByRole('button', { name: /\+ Log Progress/i })).toBeVisible();

    const entriesToLog = [
      {
        date: '2026-09-01',
        weight: '82.0',
        fat: '21.5',
        chest: '99.0',
        arms: '35.5',
        waist: '89.0',
        height: '178',
        notes: 'Baseline assessment',
      },
      {
        date: '2026-10-01',
        weight: '80.5',
        fat: '20.1',
        chest: '100.0',
        arms: '36.2',
        waist: '87.5',
        height: '',
        notes: 'Mid-cycle check-in',
      },
      {
        date: '2026-11-01',
        weight: '79.6',
        fat: '19.0',
        chest: '101.2',
        arms: '37.0',
        waist: '86.0',
        height: '',
        notes: 'End of 8-week recomp',
      },
    ];

    for (const item of entriesToLog) {
      await drawer.getByRole('button', { name: /\+ Log Progress/i }).click();
      const form = drawer.getByRole('form', { name: /Log body measurement entry/i });
      await expect(form).toBeVisible();

      await form.locator('#bp-date').fill(item.date);
      await form.locator('#bp-weight').fill(item.weight);
      await form.locator('#bp-bodyfat').fill(item.fat);
      await form.locator('#bp-chest').fill(item.chest);
      await form.locator('#bp-arms').fill(item.arms);
      await form.locator('#bp-waist').fill(item.waist);
      if (item.height) {
        await form.locator('#bp-height').fill(item.height);
      }
      await form.locator('#bp-notes').fill(item.notes);

      await form.getByRole('button', { name: /Save Measurement/i }).click();
      await expect(form).toBeHidden();
    }

    // Verify Summary Bento Cards & Delta Math vs First Entry + Auto-BMI
    await expect(drawer.getByText('3 Entries Logged')).toBeVisible();
    await expect(drawer.getByText('-2.4 kg since start')).toBeVisible();
    await expect(drawer.getByText('-2.5 % since start')).toBeVisible();
    await expect(drawer.getByText('+2.2 cm since start')).toBeVisible();
    await expect(drawer.getByText('+1.5 cm since start')).toBeVisible();
    await expect(drawer.getByText('-3.0 cm since start')).toBeVisible();
    await expect(drawer.getByText('25.1', { exact: true }).first()).toBeVisible();

    // Verify Measurement History List shows newest first
    const historyDates = await drawer
      .locator('[data-testid="bp-history-date"]')
      .allTextContents();
    expect(historyDates.length).toBe(3);
    expect(historyDates[0]).toContain('Nov');
    expect(historyDates[historyDates.length - 1]).toContain('Sep');

    // Verify Recharts SVG renders cleanly across all 3 Metric Filter Pills
    const chartContainer = drawer.locator('.recharts-responsive-container');
    await chartContainer.scrollIntoViewIfNeeded();
    await expect(chartContainer).toBeVisible();
    await expect(chartContainer.locator('svg')).toBeVisible();

    // Hover over middle data point on chart to validate custom dark glass tooltip
    const chartBox = await chartContainer.boundingBox();
    expect(chartBox).not.toBeNull();
    if (chartBox) {
      await page.mouse.move(
        chartBox.x + chartBox.width * 0.55,
        chartBox.y + chartBox.height * 0.5
      );
      await expect(drawer.getByTestId('bp-chart-tooltip')).toBeVisible();
    }

    await drawer.getByRole('button', { name: 'Upper Body (Chest & Arms)', exact: true }).click();
    await expect(chartContainer.locator('svg')).toBeVisible();
    await expect(drawer.getByText('Chest (cm)').first()).toBeVisible();
    await expect(drawer.getByText('Arms (cm)').first()).toBeVisible();

    await drawer.getByRole('button', { name: 'Waist', exact: true }).click();
    await expect(chartContainer.locator('svg')).toBeVisible();
    await expect(drawer.getByText('Waist (cm)').first()).toBeVisible();

    await drawer.getByRole('button', { name: 'Weight & Body Fat %', exact: true }).click();

    // Verify 375px (Mobile), 768px (Tablet), and 1440px (Desktop) zero overflow + healthy chart bounds
    const originalViewport = page.viewportSize();
    for (const vp of [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await expect
        .poll(async () => {
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            svgWidth:
              document.querySelector('.recharts-responsive-container svg')?.getBoundingClientRect().width ?? 0,
          }));
          return (
            metrics.scrollWidth <= metrics.innerWidth + 1 &&
            metrics.svgWidth > 150 &&
            metrics.svgWidth <= metrics.innerWidth
          );
        })
        .toBe(true);
    }
    if (originalViewport) {
      await page.setViewportSize(originalViewport);
    }

    // Delete middle entry (Oct 2026) and confirm count & persistence after reload
    await drawer.getByRole('button', { name: /Delete measurement from .*Oct.*2026/i }).click();
    await expect(drawer.getByText('2 Entries Logged')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Aarav One')).toBeVisible();
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const drawerAfterReload = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    await drawerAfterReload.getByRole('tab', { name: /Body Progress/i }).click();
    await expect(drawerAfterReload.getByText('2 Entries Logged')).toBeVisible();

    // Confirm zero runtime console/page errors across all interactive flows
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Enforce cross-branch 403 isolation using logged-in Branch 1 Admin token against Branch 2 member
    const token = await page.evaluate(() => localStorage.getItem('lakzee_token'));
    expect(token).toBeTruthy();
    const crossBranchRes = await page.request.get(
      `${E2E_API_ORIGIN}/api/members/member-branch2-001/progress`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    expect(crossBranchRes.status()).toBe(403);
  });
});
