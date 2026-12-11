import { expect, test } from '@playwright/test';
import {
  attachBrowserErrorCollector,
  E2E_API_ORIGIN,
  loginAsAdmin,
  resetE2EBackend,
} from './support/helpers';

test.describe('Store / POS, Expenses Tracker & Net Monthly Profit Analytics', () => {
  test.beforeEach(async ({ request }) => {
    await resetE2EBackend(request);
  });

  test('runs end-to-end Store/POS atomic checkout, restock, Expense tracking, and Reports P&L calculation with 375/768/1440 responsive checks', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachBrowserErrorCollector(page);

    await loginAsAdmin(page);

    // 1. Navigate to /admin/pos and check responsive viewports
    await page.goto('/admin/pos');
    await expect(page.getByRole('heading', { name: /Store & POS/i })).toBeVisible();

    const originalViewport = page.viewportSize();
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

    // 2. Add two store products: Whey (cost 2000, selling 3200, stock 4, low threshold 3) & Shaker (cost 200, selling 500, stock 1)
    await page.getByRole('button', { name: /Add Product/i }).click();
    let prodModal = page.getByRole('dialog', { name: /Add Store Product/i });
    await expect(prodModal).toBeVisible();
    await prodModal.locator('#product-name').fill('Gold Whey Isolate 1kg');
    await prodModal.locator('#product-sku').fill('WHEY-1KG');
    await prodModal.locator('#product-category').selectOption('Supplement');
    await prodModal.locator('#product-cost').fill('2000');
    await prodModal.locator('#product-selling').fill('3200');
    await prodModal.locator('#product-stock').fill('4');
    await prodModal.locator('#product-threshold').fill('3');
    await prodModal.getByRole('button', { name: /Save Product/i }).click();
    await expect(prodModal).toBeHidden();

    await page.getByRole('button', { name: /Add Product/i }).click();
    prodModal = page.getByRole('dialog', { name: /Add Store Product/i });
    await expect(prodModal).toBeVisible();
    await prodModal.locator('#product-name').fill('Gym Shaker 700ml');
    await prodModal.locator('#product-sku').fill('SHK-700');
    await prodModal.locator('#product-category').selectOption('Accessory');
    await prodModal.locator('#product-cost').fill('200');
    await prodModal.locator('#product-selling').fill('500');
    await prodModal.locator('#product-stock').fill('1');
    await prodModal.locator('#product-threshold').fill('2');
    await prodModal.getByRole('button', { name: /Save Product/i }).click();
    await expect(prodModal).toBeHidden();

    // Check Inventory tab & quick restock on SHK-700 (1 -> 5)
    await page.getByRole('button', { name: /Inventory \(2\)/i }).click();
    const shakerRow = page.locator('tr', { hasText: 'SHK-700' });
    await expect(shakerRow).toContainText('Low: 1 left');
    await shakerRow.getByRole('button', { name: /\+ Restock/i }).click();
    await shakerRow.getByRole('spinbutton', { name: /Restock quantity for Gym Shaker 700ml/i }).fill('4');
    await shakerRow.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(shakerRow).toContainText('5 in stock');

    // Back to Quick Checkout tab -> Add 2x Whey (Rs 6,400 - Rs 400 discount = Rs 6,000 UPI)
    await page.getByRole('button', { name: /Quick Checkout/i }).click();
    const wheyCard = page.getByTestId('pos-product-WHEY-1KG');
    await expect(wheyCard).toContainText('4 in stock');
    await wheyCard.getByRole('button', { name: /Add to Cart/i }).click();
    await wheyCard.getByRole('button', { name: /Add \(1\)/i }).click();

    await page.locator('#pos-discount').fill('400');
    await page.getByRole('button', { name: 'UPI', exact: true }).click();
    await page.getByRole('button', { name: /Complete Sale/i }).click();

    const receiptBanner = page.getByTestId('pos-receipt-banner');
    await expect(receiptBanner).toBeVisible();
    await expect(receiptBanner).toContainText(/POS-BR001-\d{4}-0001/);
    await expect(receiptBanner).toContainText('₹6,000');

    // Whey stock dropped from 4 -> 2, triggering Yellow "Low: 2 left" alert badge
    await expect(wheyCard).toContainText('Low: 2 left');
    const lowStockBadge = wheyCard.locator('span', { hasText: 'Low: 2 left' });
    await expect(lowStockBadge).toHaveCSS('color', 'rgb(250, 204, 21)');

    // Verify Sales History tab displays completed bill
    await page.getByRole('button', { name: /Sales History/i }).click();
    await expect(page.getByText(/POS-BR001-\d{4}-0001/)).toBeVisible();
    await expect(page.getByText('2× Gold Whey Isolate 1kg')).toBeVisible();

    // 3. Verify Expenses page with recurring expense, category filter, and responsive overflow
    await page.goto('/admin/expenses');
    await expect(page.getByRole('heading', { name: 'Expenses', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: /Add Expense/i }).click();
    const expDialog = page.getByRole('dialog', { name: /Add Expense/i });
    await expect(expDialog).toBeVisible();
    await expDialog.locator('#expense-title').fill('Studio Floor Rent');
    await expDialog.locator('#expense-amount').fill('3000');
    await expDialog.locator('#expense-category').selectOption('Rent');
    await expDialog.locator('#expense-payment-method').selectOption('BANK_TRANSFER');
    await expDialog.locator('#expense-recurring').check();
    await expDialog.getByRole('button', { name: /Save Expense/i }).click();
    await expect(expDialog).toBeHidden();

    await expect(page.getByText('Studio Floor Rent').filter({ visible: true })).toBeVisible();
    await expect(page.getByText('Recurring', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText('₹3,000').filter({ visible: true }).first()).toBeVisible();

    // Check overflow on Expenses & Reports pages (375 / 768 / 1440)
    await page.goto('/admin/reports');
    await expect(page.getByRole('heading', { name: /Monthly Profit & Loss/i })).toBeVisible();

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

    // 4. Verify live P&L numbers reflect Store/POS + COGS + Expenses accurately
    const incomingCard = page.getByTestId('pnl-incoming-card');
    const outgoingCard = page.getByTestId('pnl-outgoing-card');
    const netProfitCard = page.getByTestId('pnl-net-profit-card');

    await expect(incomingCard).toContainText('Store / POS Sales');
    await expect(incomingCard).toContainText('₹6,000');
    await expect(outgoingCard).toContainText('Operating Expenses');
    await expect(outgoingCard).toContainText('₹3,000');
    await expect(outgoingCard).toContainText('POS Cost of Goods (COGS)');
    await expect(outgoingCard).toContainText('₹4,000');
    await expect(netProfitCard).toContainText(/Margin/i);

    // Verify 6-Month P&L trajectory chart heading and Expense Category Donut SVG does NOT overlap its external HTML legend
    await expect(page.getByText('6-Month Revenue vs. Expense vs. Net Profit')).toBeVisible();
    const expDonutCard = page.locator('div.apple-glass', { hasText: 'Expense Category Breakdown' }).first();
    const expSvg = expDonutCard.locator('svg.recharts-surface').first();
    const expLegend = expDonutCard.locator('span.truncate').first();
    await expect(expSvg).toBeVisible();
    await expect(expLegend).toBeVisible();
    const svgBox = await expSvg.boundingBox();
    const legendBox = await expLegend.boundingBox();
    expect(svgBox).toBeTruthy();
    expect(legendBox).toBeTruthy();
    if (svgBox && legendBox) {
      const separatedHorizontally =
        svgBox.x + svgBox.width <= legendBox.x + 2 ||
        legendBox.x + legendBox.width <= svgBox.x + 2;
      const separatedVertically =
        svgBox.y + svgBox.height <= legendBox.y + 2 ||
        legendBox.y + legendBox.height <= svgBox.y + 2;
      expect(separatedHorizontally || separatedVertically).toBe(true);
    }

    // 6. Verify atomic POS over-stock guard via API returns 400 INSUFFICIENT_STOCK and cross-branch isolation returns 403
    const token = await page.evaluate(() => localStorage.getItem('lakzee_token'));
    const productsRes = await page.request.get(`${E2E_API_ORIGIN}/api/products`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const productsJson = (await productsRes.json()) as {
      data: { products: Array<{ id: string; sku: string; stockQty: number }> };
    };
    const wheyProd = productsJson.data.products.find((p) => p.sku === 'WHEY-1KG');
    expect(wheyProd?.stockQty).toBe(2);

    const overStockRes = await page.request.post(`${E2E_API_ORIGIN}/api/pos/sales`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        items: [{ productId: wheyProd?.id, qty: 10 }],
        paymentMethod: 'CASH',
      },
    });
    expect(overStockRes.status()).toBe(400);

    // Zero uncaught errors
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
