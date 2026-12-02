import { describe, expect, it } from 'vitest';
import {
  buildUpiPaymentUri,
  DEFAULT_PRIMARY_PAYEE_NAME,
  DEFAULT_PRIMARY_QR_IMAGE_URL,
  DEFAULT_PRIMARY_UPI_ID,
  DEFAULT_SECONDARY_PAYEE_NAME,
  DEFAULT_SECONDARY_QR_IMAGE_URL,
  DEFAULT_SECONDARY_UPI_ID,
  isValidUpiVpa,
  isValidUtrNumber,
  normalizeUtrNumber,
  resolveBranchPaymentConfig,
} from '../../src/services/payments/upi.utils';

describe('Direct UPI QR Utilities & Configuration Resolution', () => {
  it('validates UPI VPA handles and normalizes UTR reference numbers', () => {
    expect(isValidUpiVpa('9087689926-xdda@axl')).toBe(true);
    expect(isValidUpiVpa('9087520750-3@ybl')).toBe(true);
    expect(isValidUpiVpa('not-a-upi-id')).toBe(false);
    expect(isValidUpiVpa('')).toBe(false);

    expect(normalizeUtrNumber('  4337 1234 5678  ')).toBe('433712345678');
    expect(isValidUtrNumber('433712345678')).toBe(true);
    expect(isValidUtrNumber('T2612021234567890')).toBe(true);
    expect(isValidUtrNumber('12345')).toBe(false);
  });

  it('defaults branch UPI config to Primary & Backup PhonePe QR accounts in UPI_DIRECT mode', () => {
    const resolved = resolveBranchPaymentConfig(null);
    expect(resolved.mode).toBe('UPI_DIRECT');
    expect(resolved.upiConfigured).toBe(true);
    expect(resolved.primary).toEqual({
      slot: 'PRIMARY',
      label: 'Primary QR (Main)',
      upiId: DEFAULT_PRIMARY_UPI_ID,
      payeeName: DEFAULT_PRIMARY_PAYEE_NAME,
      qrImageUrl: DEFAULT_PRIMARY_QR_IMAGE_URL,
    });
    expect(resolved.secondary).toEqual({
      slot: 'SECONDARY',
      label: 'Backup QR (Secondary)',
      upiId: DEFAULT_SECONDARY_UPI_ID,
      payeeName: DEFAULT_SECONDARY_PAYEE_NAME,
      qrImageUrl: DEFAULT_SECONDARY_QR_IMAGE_URL,
    });
  });

  it('builds NPCI-compliant upi://pay deep links using %20 encoding', () => {
    const uri = buildUpiPaymentUri({
      upiId: DEFAULT_PRIMARY_UPI_ID,
      payeeName: 'Sakthivel Dharman',
      amountInr: 1432,
      transactionNote: 'Lakzee #001 Monthly',
      transactionRef: 'LKZ001TEST',
    });

    expect(uri.startsWith('upi://pay?')).toBe(true);
    expect(uri).toContain('pa=9087689926-xdda%40axl');
    expect(uri).toContain('pn=Sakthivel%20Dharman');
    expect(uri).not.toContain('Sakthivel+Dharman');
    expect(uri).toContain('am=1432.00');
    expect(uri).toContain('cu=INR');
    expect(uri).toContain('mc=0000');
    expect(uri).toContain('tn=Lakzee%20%23001%20Monthly');
    expect(uri).toContain('tr=LKZ001TEST');
  });

  it('defaults to BOTH mode when Razorpay is configured and onlinePaymentMode is omitted, while honoring explicit UPI_DIRECT', () => {
    const bothResolved = resolveBranchPaymentConfig(
      { onlinePaymentMode: '' },
      {
        razorpay: {
          configured: true,
          mockMode: false,
          testMode: true,
          keyIdPrefix: 'rzp_test_U75...',
        },
      }
    );
    expect(bothResolved.mode).toBe('BOTH');
    expect(bothResolved.razorpay?.testMode).toBe(true);

    const explicitDirect = resolveBranchPaymentConfig(
      { onlinePaymentMode: 'UPI_DIRECT' },
      {
        razorpay: {
          configured: true,
          mockMode: false,
          testMode: true,
          keyIdPrefix: 'rzp_test_U75...',
        },
      }
    );
    expect(explicitDirect.mode).toBe('UPI_DIRECT');
    expect(explicitDirect.supportWhatsapp).toBe('+918072360246');

    const customSupport = resolveBranchPaymentConfig({ contactPhone: '80723 60246' });
    expect(customSupport.supportWhatsapp).toBe('+918072360246');
  });
});
