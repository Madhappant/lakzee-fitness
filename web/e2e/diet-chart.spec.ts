import fs from 'fs';
import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_API_ORIGIN,
  loginAsAdmin,
  navigateToMembers,
  resetE2EBackend,
} from './support/helpers';

test.describe('Member Diet Chart, Food Picker, Macro Math, PDF & WhatsApp Export', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('filters Food Library, builds 5-meal diet chart with multipliers, persists across reload, exports PDF & WhatsApp URL, checks 375/768/1440 viewports, and enforces 403 isolation', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await loginAsAdmin(page);
    await navigateToMembers(page);
    await expect(page.getByText('Aarav One')).toBeVisible();

    // Open Aarav One Drawer -> Diet Chart tab
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const drawer = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    await expect(drawer).toBeVisible();

    await drawer.getByRole('tab', { name: /Diet Chart/i }).click();
    await expect(drawer.getByRole('button', { name: /Create Diet Plan/i })).toBeVisible();

    await drawer.getByRole('button', { name: /Create Diet Plan/i }).click();
    const builder = page.getByRole('dialog', { name: /Diet chart builder for Aarav One/i });
    await expect(builder).toBeVisible();

    // Verify Goal Presets auto-fill macro targets
    await builder.getByRole('button', { name: 'Bulking', exact: true }).click();
    await expect(builder.locator('#diet-target-cal')).toHaveValue('2800');
    await builder.getByRole('button', { name: 'Body Recomp', exact: true }).click();
    await expect(builder.locator('#diet-target-cal')).toHaveValue('2200');
    await builder.locator('#diet-plan-title').fill('Athlete Recomp — 2200 kcal');
    await builder.getByRole('button', { name: 'Non-Veg', exact: true }).first().click();

    // Verify Food Picker dietType & category filters
    const dietFilterGroup = builder.getByRole('group', { name: /Filter foods by diet type/i });
    await dietFilterGroup.getByRole('button', { name: 'Veg', exact: true }).click();
    await expect(
      builder.getByRole('button', { name: /Add Paneer \(Low-Fat Cottage Cheese\)/i })
    ).toBeVisible();
    await expect(
      builder.getByRole('button', { name: /Add Chicken Breast \(Grilled\)/i })
    ).toBeHidden();

    await dietFilterGroup.getByRole('button', { name: 'Non-Veg', exact: true }).click();
    await expect(
      builder.getByRole('button', { name: /Add Chicken Breast \(Grilled\)/i })
    ).toBeVisible();

    await dietFilterGroup.getByRole('button', { name: 'All Diets', exact: true }).click();

    // Populate 5 meal slots with serving multipliers
    // 1. Breakfast (active by default)
    const searchInput = builder.getByLabel('Search food library');
    await searchInput.fill('Whole Eggs');
    await builder.getByRole('button', { name: /Add Whole Eggs \(Boiled\)/i }).click();
    await builder.getByRole('button', { name: '1.5x', exact: true }).first().click();

    await searchInput.fill('Rolled Oats');
    await builder.getByRole('button', { name: /Add Rolled Oats/i }).click();

    // 2. Pre-Workout
    await builder.getByRole('button', { name: /Pre-Workout/i }).first().click();
    await searchInput.fill('Banana');
    await builder.getByRole('button', { name: /Add Banana \(Ripe Medium\)/i }).click();

    // 3. Lunch
    await builder.getByRole('button', { name: /Lunch/i }).first().click();
    await searchInput.fill('Chicken Breast');
    await builder.getByRole('button', { name: /Add Chicken Breast \(Grilled\)/i }).click();
    await builder.getByRole('button', { name: '1.5x', exact: true }).first().click();

    await searchInput.fill('Steamed White Rice');
    await builder.getByRole('button', { name: /Add Steamed White Rice/i }).click();

    // 4. Post-Workout
    await builder.getByRole('button', { name: /Post-Workout/i }).first().click();
    await searchInput.fill('Whey Protein Isolate');
    await builder.getByRole('button', { name: /Add Whey Protein Isolate/i }).click();

    // 5. Dinner + Custom Food Item test
    await builder.getByRole('button', { name: /Dinner/i }).first().click();
    await searchInput.fill('Paneer');
    await builder.getByRole('button', { name: /Add Paneer \(Low-Fat Cottage Cheese\)/i }).click();

    await searchInput.fill('Chapati');
    await builder.getByRole('button', { name: /Add Whole Wheat Chapati \/ Phulka/i }).click();

    // Expected Live Macro Total across 5 meals:
    // Breakfast: Whole Eggs 1.5x (216 kcal, 18.9P, 1.5C, 15F) + Oats 1x (190, 6.5P, 34C, 3.4F)
    // Pre-Workout: Banana 1x (105, 1.3P, 27C, 0.4F)
    // Lunch: Chicken 1.5x (247.5, 46.5P, 0C, 5.4F) + White Rice 1x (195, 4.0P, 42.5C, 0.4F)
    // Post-Workout: Whey Isolate 1x (118, 26.0P, 1.5C, 0.8F)
    // Dinner: Paneer 1x (210, 20.0P, 4.5C, 12.0F) + Chapati 1x (210, 7.0P, 40.0C, 2.2F)
    // Daily Total: 1491.5 kcal, 130.2g P, 151g C, 39.6g F
    const liveStrip = builder.getByTestId('diet-builder-live-macros');
    await expect(liveStrip).toContainText('1491.5');
    await expect(liveStrip).toContainText('130.2');

    // Add Supplements note & save
    await builder
      .locator('#diet-supplements-note')
      .fill('5g Creatine post-workout + 1 Multivitamin after breakfast');

    // Check 375px zero overflow inside Builder Modal
    const originalViewport = page.viewportSize();
    await page.setViewportSize({ width: 375, height: 812 });
    const modalScrollOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(modalScrollOverflow).toBe(true);
    if (originalViewport) {
      await page.setViewportSize(originalViewport);
    }

    await builder.getByRole('button', { name: /Save Diet Chart/i }).click();
    await expect(builder).toBeHidden();

    // Verify Daily Macro Bento & Structured Meal Timeline on Drawer Diet Chart tab
    const macroBento = drawer.getByTestId('diet-macro-bento');
    await expect(macroBento).toBeVisible();
    await expect(macroBento).toContainText('1491.5');
    await expect(macroBento).toContainText('2200 kcal');
    await expect(macroBento).toContainText('130.2 g');

    const timeline = drawer.getByTestId('diet-meal-timeline');
    await expect(timeline).toContainText('Breakfast');
    await expect(timeline).toContainText('Pre-Workout');
    await expect(timeline).toContainText('Lunch');
    await expect(timeline).toContainText('Post-Workout');
    await expect(timeline).toContainText('Dinner');
    await expect(drawer).toContainText('5g Creatine post-workout');

    // Verify WhatsApp Share Link & formatted payload
    const waLink = drawer.getByTestId('diet-whatsapp-share-link');
    await expect(waLink).toBeVisible();
    const waHref = await waLink.getAttribute('href');
    expect(waHref).toMatch(/^https:\/\/wa\.me\/.*text=/);
    expect(decodeURIComponent(waHref || '')).toContain('Athlete Recomp');
    expect(decodeURIComponent(waHref || '')).toContain('1491.5 / 2200 kcal');

    // Verify Branded PDF Download
    const downloadPromise = page.waitForEvent('download');
    await drawer.getByRole('button', { name: /Download PDF/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Diet-Chart-001.pdf');
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    if (downloadedPath) {
      const pdfBytes = fs.readFileSync(downloadedPath);
      expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    }

    // Verify 375px / 768px / 1440px responsive layout inside Diet Chart view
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

    // Reload page and confirm persistence
    await page.reload();
    await expect(page.getByText('Aarav One')).toBeVisible();
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const drawerAfterReload = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    await drawerAfterReload.getByRole('tab', { name: /Diet Chart/i }).click();
    await expect(drawerAfterReload.getByTestId('diet-macro-bento')).toContainText('1491.5');
    await expect(drawerAfterReload.getByTestId('diet-meal-timeline')).toContainText('Dinner');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Enforce cross-branch 403 isolation
    const token = await page.evaluate(() => localStorage.getItem('lakzee_token'));
    expect(token).toBeTruthy();
    const crossBranchDietRes = await page.request.get(
      `${E2E_API_ORIGIN}/api/members/member-branch2-001/diet`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    expect(crossBranchDietRes.status()).toBe(403);
  });
});
