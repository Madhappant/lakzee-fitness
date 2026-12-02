import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  loginAsAdmin,
  navigateToMembers,
  resetE2EBackend,
} from './support/helpers';

test.describe('Direct UPI QR Code & UTR Verification E2E', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('renders Primary & Backup PhonePe QR with clickable UPI redirect, submits UTR, and approves in Admin Payments', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await loginAsAdmin(page);

    // 1. Verify Admin Settings shows Primary + Backup QR configuration cleanly
    await page.goto('/admin/settings');
    await expect(page.getByText(/Direct UPI QR & Online Payments/i)).toBeVisible();
    await expect(page.locator('input[name="upiId"]')).toHaveValue('9087689926-xdda@axl');
    await expect(page.locator('input[name="secondaryUpiId"]')).toHaveValue('9087520750-3@ybl');

    // 2. Navigate to Members -> verify Send WhatsApp payment link CTA & capture signed renewal link
    await navigateToMembers(page);
    await expect(page.getByLabel('Send WhatsApp payment link to Meera')).toBeVisible();

    const linkResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/payments/renewal-link/') && res.request().method() === 'POST'
    );
    await page.getByLabel('Copy renewal link for Meera').click();
    const linkRes = await linkResponsePromise;
    expect(linkRes.ok()).toBeTruthy();
    const linkJson = (await linkRes.json()) as { data: { renewalUrl: string } };

    // 3. Open member renewal checkout -> Primary QR first + clickable upi://pay redirect
    const parsedUrl = new URL(linkJson.data.renewalUrl);
    await page.goto(`${parsedUrl.pathname}${parsedUrl.search}`);

    await expect(page.getByRole('heading', { name: 'Online Membership Renewal' })).toBeVisible();
    await expect(page.getByText('Primary QR (Main)')).toBeVisible();

    const qrAnchor = page.locator('a[href^="upi://pay?"]').first();
    await expect(qrAnchor).toBeVisible();
    await expect(qrAnchor).toHaveAttribute('href', /pa=9087689926-xdda%40axl/);
    await expect(qrAnchor).toHaveAttribute('href', /am=3500\.00/);
    await expect(page.locator('img[src="/qr/upi-primary.jpg"]')).toBeVisible();
    await expect(page.locator('a[href^="tez://upi/pay?"]')).toBeVisible();

    // 4. Switch to Secondary Backup QR if primary does not work
    await page.getByRole('button', { name: /Switch to Secondary QR/i }).click();
    await expect(page.getByText('Secondary Backup QR')).toBeVisible();
    await expect(qrAnchor).toHaveAttribute('href', /pa=9087520750-3%40ybl/);
    await expect(page.locator('img[src="/qr/upi-secondary.jpg"]')).toBeVisible();

    // Toggle Dynamic Auto-Fill QR view cleanly
    await page.getByRole('button', { name: /Auto-Fill ₹3500 QR/i }).click();
    await expect(qrAnchor.locator('svg[role="img"]')).toBeVisible();

    // 5. Submit 12-digit UTR number -> enters Pending Admin Verification
    await page.locator('#upi-utr-input').fill('433798765432');
    await page.getByRole('button', { name: /Submit UPI Payment & Activate/i }).click();

    await expect(page.getByText('Pending Admin Verification')).toBeVisible();
    await expect(page.getByText('433798765432')).toBeVisible();
    await expect(page.locator('a[href^="https://wa.me/918072360246"]')).toBeVisible();

    // 6. Admin opens /admin/payments?tab=ONLINE -> approves submission -> receipt PDF becomes active
    await page.goto('/admin/payments?tab=ONLINE');
    await expect(page.getByRole('button', { name: /Pending Verification \(1\)/i })).toBeVisible();
    await expect(page.getByText('433798765432')).toBeVisible();
    await expect(page.getByText('SECONDARY')).toBeVisible();

    await page.getByRole('button', { name: /Approve & Activate/i }).first().click();

    await expect(page.getByText('Captured').first()).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Receipt/i }).first().click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^Receipt-INV-BR001-.*\.pdf$/i);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
