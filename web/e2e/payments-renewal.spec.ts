import { expect, test } from '@playwright/test';
import {
  E2E_API_ORIGIN,
  attachBrowserErrorCollector,
  loginAsAdmin,
  navigateToMembers,
  resetE2EBackend,
} from './support/helpers';

test.describe('Razorpay Online Renewals, One-Click Links & PDF Receipts E2E', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('copies one-click renewal link, completes Razorpay UPI checkout, downloads PDF receipt, and inspects Admin Payments Transactions', async ({
    page,
    request,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    // Expose genuine test-server HMAC signer so Razorpay checkout callback uses real server verification
    await page.exposeFunction('__lakzeeE2ESignOrder', async (orderId: string) => {
      const res = await request.post(`${E2E_API_ORIGIN}/__test__/sign-payment`, {
        data: { orderId },
      });
      expect(res.ok()).toBeTruthy();
      return res.json();
    });

    await loginAsAdmin(page);
    // Enable BOTH mode so Razorpay Checkout flow remains active alongside Direct UPI QR in this test
    await page.goto('/admin/settings');
    await page.locator('#onlinePaymentMode').selectOption('BOTH');
    await page.getByRole('button', { name: /Save Configuration/i }).click();
    await expect(page.getByText('Settings updated successfully!')).toBeVisible();

    await navigateToMembers(page);

    // Generate & capture the signed one-click renewal link via the Members row button
    const linkResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/payments/renewal-link/') && res.request().method() === 'POST'
    );
    const copyBtn = page.getByLabel('Copy renewal link for Meera');
    await expect(copyBtn).toBeVisible();
    await copyBtn.click();

    const linkRes = await linkResponsePromise;
    expect(linkRes.ok()).toBeTruthy();
    const linkJson = (await linkRes.json()) as { data: { renewalUrl: string; token: string } };
    expect(linkJson.data.token.length).toBeGreaterThan(20);
    await expect(page.getByText(/renewal link/i).first()).toBeVisible();

    // Stub window.Razorpay checkout modal cleanly before navigating to /renew?token=...
    await page.addInitScript(() => {
      (window as unknown as { Razorpay: unknown }).Razorpay = class MockRazorpayCheckout {
        private readonly opts: Record<string, unknown>;
        constructor(opts: Record<string, unknown>) {
          this.opts = opts;
        }
        open() {
          const orderId = String(this.opts.order_id || '');
          const signFn = (window as unknown as { __lakzeeE2ESignOrder: (id: string) => Promise<unknown> })
            .__lakzeeE2ESignOrder;
          void signFn(orderId).then((signed) => {
            const handler = this.opts.handler as ((resp: unknown) => void) | undefined;
            handler?.(signed);
          });
        }
        on() {
          // no-op listener registration
        }
      };
    });

    // Open one-click /renew?token=... route on the frontend origin cleanly
    const parsedUrl = new URL(linkJson.data.renewalUrl);
    await page.goto(`${parsedUrl.pathname}${parsedUrl.search}`);

    await expect(page.getByRole('heading', { name: 'Online Membership Renewal' })).toBeVisible();
    await expect(page.getByText('Meera Two').first()).toBeVisible();
    await expect(page.getByText('Pro Strength').first()).toBeVisible();

    // Pay via UPI / Razorpay CTA
    await page.getByRole('button', { name: /Pay via UPI \/ Razorpay/i }).click();

    await expect(page.getByText('Payment Captured')).toBeVisible();
    await expect(page.getByText(/INV-BR001-/i).first()).toBeVisible();

    // Download branded PDF receipt directly from checkout confirmation
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Receipt \(PDF\)/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^Receipt-INV-BR001-.*\.pdf$/i);

    // Verify transaction appears inside Admin -> Payments -> UPI QR & Online Transactions
    await page.goto('/admin/payments');
    await expect(page.getByRole('heading', { name: 'Payments & Subscriptions' })).toBeVisible();
    await page.getByRole('button', { name: /UPI QR & Online Transactions/i }).click();

    await expect(page.getByText('Meera Two').first()).toBeVisible();
    await expect(page.getByText('Captured').first()).toBeVisible();

    const [adminDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Receipt/i }).first().click(),
    ]);
    expect(adminDownload.suggestedFilename()).toMatch(/^Receipt-INV-BR001-.*\.pdf$/i);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('allows signed-in Member to access /member/subscriptions, Renew CTA, and online receipt history', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await page.goto('/login');
    await page.locator('#login-email').fill('aarav.001@lakzee.test');
    await page.locator('#login-password').fill('TestPass!2026');
    await page.getByRole('button', { name: /Enter Studio/i }).click();

    await page.waitForURL('**/member**');
    await page.goto('/member/subscriptions');

    await expect(page.getByRole('heading', { name: 'My Subscriptions' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Renew \/ Pay via UPI/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Tax Receipts \(PDF\)/i })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Admin Payments Pending modal strictly excludes PAID subscriptions even when legacy balanceAmount is non-zero', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await page.route('**/api/subscriptions/stats*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            todaysCollection: 3500,
            thisMonth: 7000,
            totalRecords: 2,
            totalPending: 13770,
          },
        }),
      });
    });

    await page.route('**/api/subscriptions', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      const nowIso = new Date().toISOString();
      const futureIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 'sub-paid-stale-legacy',
              memberId: 'mp-1',
              planId: 'plan-1',
              startDate: nowIso,
              endDate: futureIso,
              status: 'ACTIVE',
              paymentStatus: 'PAID',
              paymentMethod: 'UPI',
              balanceAmount: 60476,
              createdAt: nowIso,
              plan: { id: 'plan-1', name: 'Yearly Elite', price: 8555, durationDays: 365 },
              member: {
                id: 'mp-1',
                memberId: '001',
                user: { id: 'u-1', firstName: 'Paid', lastName: 'Member', email: 'paid@lakzee.test', phone: '9876543210' },
              },
            },
            {
              id: 'sub-pending-real',
              memberId: 'mp-2',
              planId: 'plan-2',
              startDate: nowIso,
              endDate: futureIso,
              status: 'ACTIVE',
              paymentStatus: 'PENDING',
              paymentMethod: 'CASH',
              balanceAmount: 13770,
              createdAt: nowIso,
              plan: { id: 'plan-2', name: 'Yearly Standard', price: 20000, durationDays: 365 },
              member: {
                id: 'mp-2',
                memberId: '002',
                user: { id: 'u-2', firstName: 'Pending', lastName: 'Member', email: 'pending@lakzee.test', phone: '9876543211' },
              },
            },
          ],
        }),
      });
    });

    await loginAsAdmin(page);
    await page.goto('/admin/payments');

    const pendingCard = page.getByRole('button', { name: 'View pending payment members' });
    await expect(pendingCard).toBeVisible();
    await expect(pendingCard).toContainText('13,770');

    // Table row for Paid Member should stay PAID (no red Bal badge from stale balanceAmount)
    await expect(page.getByText('Bal: ₹60476')).toHaveCount(0);

    await pendingCard.click();

    const dialog = page.getByRole('dialog', { name: 'Pending Amount & Members' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Pending Amount & Members' })).toBeVisible();
    await expect(dialog.getByText('Total: 1 records')).toBeVisible();
    await expect(dialog.getByText('Total Due:').locator('..')).toContainText('₹13,770');
    await expect(dialog.getByText('Pending Member')).toBeVisible();
    await expect(dialog.getByText('Paid Member')).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
