import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  loginAsAdmin,
  navigateToMembers,
  resetE2EBackend,
} from './support/helpers';

test.describe('Semantic Colors, Ambient Motion Graphics & Classic-to-Modern Member Workouts', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('renders GPU AmbientMotionBackground & strict Red/Yellow/Green semantic colors across Dashboard, Members, and Payments', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await page.goto('/login');
    const loginAmbient = await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="ambient-motion-background"]') as HTMLElement | null;
      const orb = document.querySelector('.ambient-orb-gold-primary') as HTMLElement | null;
      const bodyStyle = getComputedStyle(document.body);
      const stageStyle = stage ? getComputedStyle(stage) : null;
      const orbStyle = orb ? getComputedStyle(orb) : null;
      return {
        exists: Boolean(stage),
        position: stageStyle?.position,
        zIndex: stageStyle?.zIndex,
        pointerEvents: stageStyle?.pointerEvents,
        bodyBg: bodyStyle.backgroundColor,
        orbAnimation: orbStyle?.animationName,
      };
    });

    expect(loginAmbient.exists).toBe(true);
    expect(loginAmbient.position).toBe('fixed');
    expect(loginAmbient.zIndex).toBe('-1');
    expect(loginAmbient.pointerEvents).toBe('none');
    expect(loginAmbient.bodyBg).toBe('rgba(0, 0, 0, 0)');
    expect(loginAmbient.orbAnimation).toContain('ambientDriftOne');

    await loginAsAdmin(page);

    // Dashboard Semantic KPI Colors:
    // Monthly Revenue, Total Active Members, Today's Collection -> Green rgb(34, 197, 94)
    // Expiring in 7 Days -> Yellow rgb(250, 204, 21)
    // Pending Amount, Expired -> Red rgb(239, 68, 68)
    const dashboardColors = await page.evaluate(() => {
      const getCardColor = (label: string) => {
        const heading = Array.from(document.querySelectorAll('h3')).find(
          (el) => el.textContent?.trim() === label
        );
        const card = heading?.closest('div[tabindex], div.glass-card, div.apple-glass');
        const valueEl = card?.querySelector('p.font-mono-metric.font-bold');
        return valueEl ? getComputedStyle(valueEl).color : '';
      };

      const layoutRoot = document.querySelector('.theme-adaptive') as HTMLElement | null;
      return {
        monthlyRevenue: getCardColor('Monthly Revenue'),
        activeMembers: getCardColor('Total Active Members'),
        todaysCollection: getCardColor("Today's Collection"),
        expiring: getCardColor('Expiring in 7 Days'),
        pending: getCardColor('Pending Amount'),
        expired: getCardColor('Expired'),
        layoutBg: layoutRoot ? getComputedStyle(layoutRoot).backgroundColor : '',
      };
    });

    expect(dashboardColors.monthlyRevenue).toBe('rgb(34, 197, 94)');
    expect(dashboardColors.activeMembers).toBe('rgb(34, 197, 94)');
    expect(dashboardColors.todaysCollection).toBe('rgb(34, 197, 94)');
    expect(dashboardColors.expiring).toBe('rgb(250, 204, 21)');
    expect(dashboardColors.pending).toBe('rgb(239, 68, 68)');
    expect(dashboardColors.expired).toBe('rgb(239, 68, 68)');
    expect(dashboardColors.layoutBg).toBe('rgba(0, 0, 0, 0)');

    // Members Table: Member #001 (Active >7d) -> Green, Member #002 (Expiring in 3d) -> Yellow (NOT green), Member #010 (Inactive) -> not green
    await navigateToMembers(page);
    await expect(page.getByText('Aarav One')).toBeVisible();
    await expect(page.getByText('Meera Two')).toBeVisible();

    const memberRowBadgeColors = await page.evaluate(() => {
      const findRowStatusColor = (nameFragment: string) => {
        const row = Array.from(document.querySelectorAll('tbody tr')).find((tr) =>
          tr.textContent?.includes(nameFragment)
        );
        const badge = row?.querySelector('td:nth-child(5) span.rounded-full');
        return {
          text: badge?.textContent?.trim() ?? '',
          color: badge ? getComputedStyle(badge).color : '',
        };
      };
      return {
        m001: findRowStatusColor('Aarav One'),
        m002: findRowStatusColor('Meera Two'),
        m010: findRowStatusColor('Kavin Ten'),
      };
    });

    expect(memberRowBadgeColors.m001.text).toBe('Active');
    expect(memberRowBadgeColors.m001.color).toBe('rgb(34, 197, 94)');
    expect(memberRowBadgeColors.m002.text).toContain('Expiring');
    expect(memberRowBadgeColors.m002.color).toBe('rgb(250, 204, 21)');
    expect(memberRowBadgeColors.m010.text).toBe('Inactive');
    expect(memberRowBadgeColors.m010.color).not.toBe('rgb(34, 197, 94)');

    // Payments KPI cards semantic verification
    await page.goto('/admin/payments');
    await expect(page.getByRole('heading', { name: 'Payments & Subscriptions' })).toBeVisible();
    const paymentsColors = await page.evaluate(() => {
      const cardColor = (headingText: string) => {
        const h = Array.from(document.querySelectorAll('h3')).find(
          (el) => el.textContent?.trim().toLowerCase() === headingText.toLowerCase()
        );
        const p = h?.closest('div[role="button"]')?.querySelector('p.text-3xl');
        return p ? getComputedStyle(p).color : '';
      };
      return {
        today: cardColor("Today's Collection"),
        month: cardColor('This Month'),
        pending: cardColor('Pending Amount'),
      };
    });

    expect(paymentsColors.today).toBe('rgb(34, 197, 94)');
    expect(paymentsColors.month).toBe('rgb(34, 197, 94)');
    expect(paymentsColors.pending).toBe('rgb(239, 68, 68)');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('filters Classic-to-Modern Exercise Library and assigns & persists a Member Workout Plan', async ({ page }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await loginAsAdmin(page);
    await navigateToMembers(page);
    await expect(page.getByText('Aarav One')).toBeVisible();

    // Open Aarav One's Athlete Dossier drawer
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const drawer = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    await expect(drawer).toBeVisible();

    // Switch to Workout / Exercises tab
    await drawer.getByRole('tab', { name: /Workout \/ Exercises/i }).click();
    await expect(drawer.getByText('No workout routine assigned')).toBeVisible();

    // Open Exercise Picker & Assigner
    await drawer.getByRole('button', { name: /Assign Workout/i }).click();
    const picker = page.getByRole('dialog', { name: /Assign workout plan for Aarav One/i });
    await expect(picker).toBeVisible();

    // Filter by Golden Era + Shoulders -> verify Arnold Press
    await picker.getByRole('button', { name: 'Golden Era', exact: true }).click();
    await picker.getByLabel('Filter by Muscle Group').selectOption('Shoulders');
    await expect(picker.getByText('Arnold Press')).toBeVisible();
    await picker
      .locator('div')
      .filter({ hasText: 'Arnold Press' })
      .getByRole('button', { name: /\+ Add/i })
      .first()
      .click();

    // Filter by Classic Foundational + Search Bench Press -> verify Bench Press
    await picker.getByRole('button', { name: 'Classic Foundational', exact: true }).click();
    await picker.getByLabel('Filter by Muscle Group').selectOption('');
    await picker.getByLabel('Search exercise library').fill('Bench Press');
    await expect(picker.getByText('Bench Press', { exact: true })).toBeVisible();
    await picker
      .locator('div')
      .filter({ hasText: /^Bench Press/ })
      .getByRole('button', { name: /\+ Add/i })
      .first()
      .click();

    // Save Workout Plan
    await picker.getByRole('button', { name: /Save Workout Plan/i }).click();
    await expect(picker).toBeHidden();

    // Verify populated exercises appear inside member drawer Workout tab
    await expect(drawer.getByText('Push / Pull / Legs')).toBeVisible();
    await expect(drawer.getByText('Arnold Press')).toBeVisible();
    await expect(drawer.getByText('Bench Press')).toBeVisible();
    await expect(drawer.getByText('Golden Era')).toBeVisible();
    await expect(drawer.getByText('Classic Foundational')).toBeVisible();

    // Reload page and confirm persistence from DB
    await page.reload();
    await expect(page.getByText('Aarav One')).toBeVisible();
    await page.getByRole('button', { name: /Aarav One/i }).click();
    const drawerAfterReload = page.getByRole('dialog', { name: /Member profile for Aarav One/i });
    await drawerAfterReload.getByRole('tab', { name: /Workout \/ Exercises/i }).click();
    await expect(drawerAfterReload.getByText('Arnold Press')).toBeVisible();
    await expect(drawerAfterReload.getByText('Bench Press')).toBeVisible();

    // Ensure zero horizontal overflow across viewports
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    );
    expect(overflow).toBe(true);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
