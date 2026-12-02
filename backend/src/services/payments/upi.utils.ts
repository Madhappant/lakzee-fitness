export const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const UPI_UTR_REGEX = /^[A-Z0-9]{8,30}$/;

export const DEFAULT_PRIMARY_UPI_ID = '9087689926-xdda@axl';
export const DEFAULT_PRIMARY_PAYEE_NAME = 'Sakthivel Dharman';
export const DEFAULT_PRIMARY_QR_IMAGE_URL = '/qr/upi-primary.jpg';

export const DEFAULT_SECONDARY_UPI_ID = '9087520750-3@ybl';
export const DEFAULT_SECONDARY_PAYEE_NAME = 'D SAKTHIVEL';
export const DEFAULT_SECONDARY_QR_IMAGE_URL = '/qr/upi-secondary.jpg';
export const DEFAULT_SUPPORT_WHATSAPP_NUMBER = '+918072360246';

export type OnlinePaymentMode = 'UPI_DIRECT' | 'RAZORPAY' | 'BOTH';
export type UpiAccountSlot = 'PRIMARY' | 'SECONDARY';

export interface ResolvedBranchUpiAccount {
  slot: UpiAccountSlot;
  label: string;
  upiId: string;
  payeeName: string;
  qrImageUrl: string | null;
}

export interface RazorpayGatewayStatus {
  configured: boolean;
  mockMode: boolean;
  testMode: boolean;
  keyIdPrefix: string | null;
}

export interface ResolvedBranchPaymentConfig {
  mode: OnlinePaymentMode;
  upiConfigured: boolean;
  primary: ResolvedBranchUpiAccount | null;
  secondary: ResolvedBranchUpiAccount | null;
  supportWhatsapp: string;
  razorpay?: RazorpayGatewayStatus;
}

export function normalizeSupportWhatsappPhone(raw?: unknown): string {
  const digits = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return `+${digits}`;
  }
  return DEFAULT_SUPPORT_WHATSAPP_NUMBER;
}

export function isValidUpiVpa(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return UPI_VPA_REGEX.test(raw.trim());
}

export function normalizeUtrNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, '').toUpperCase();
}

export function isValidUtrNumber(raw: unknown): boolean {
  const normalized = normalizeUtrNumber(raw);
  return UPI_UTR_REGEX.test(normalized);
}

export function normalizeOnlinePaymentMode(raw: unknown): OnlinePaymentMode {
  const v = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (v === 'RAZORPAY' || v === 'BOTH') return v;
  return 'UPI_DIRECT';
}

/**
 * Resolves branch UPI primary + backup accounts cleanly from Studio Settings with safe defaults.
 */
export function resolveBranchPaymentConfig(
  settings?: {
    gymName?: string | null;
    contactPhone?: string | null;
    upiId?: string | null;
    upiPayeeName?: string | null;
    upiQrImageUrl?: string | null;
    secondaryUpiId?: string | null;
    secondaryUpiPayeeName?: string | null;
    secondaryUpiQrImageUrl?: string | null;
    onlinePaymentMode?: string | null;
  } | null,
  options?: {
    razorpay?: RazorpayGatewayStatus;
  }
): ResolvedBranchPaymentConfig {
  const explicitMode =
    typeof settings?.onlinePaymentMode === 'string' ? settings.onlinePaymentMode.trim() : '';
  const razorpayReady = Boolean(options?.razorpay?.configured || options?.razorpay?.mockMode);
  const mode: OnlinePaymentMode = explicitMode
    ? normalizeOnlinePaymentMode(explicitMode)
    : razorpayReady
      ? 'BOTH'
      : 'UPI_DIRECT';
  const gymFallbackName = (settings?.gymName || '').trim() || DEFAULT_PRIMARY_PAYEE_NAME;

  const rawPrimaryId =
    settings?.upiId === null
      ? ''
      : (settings?.upiId?.trim() || DEFAULT_PRIMARY_UPI_ID);
  const primary: ResolvedBranchUpiAccount | null = rawPrimaryId
    ? {
        slot: 'PRIMARY',
        label: 'Primary QR (Main)',
        upiId: rawPrimaryId,
        payeeName: (settings?.upiPayeeName?.trim() || (rawPrimaryId === DEFAULT_PRIMARY_UPI_ID ? DEFAULT_PRIMARY_PAYEE_NAME : gymFallbackName)),
        qrImageUrl:
          settings?.upiQrImageUrl === null
            ? null
            : settings?.upiQrImageUrl?.trim() ||
              (rawPrimaryId === DEFAULT_PRIMARY_UPI_ID ? DEFAULT_PRIMARY_QR_IMAGE_URL : null),
      }
    : null;

  const rawSecondaryId =
    settings?.secondaryUpiId === null
      ? ''
      : (settings?.secondaryUpiId?.trim() || DEFAULT_SECONDARY_UPI_ID);
  const secondary: ResolvedBranchUpiAccount | null = rawSecondaryId
    ? {
        slot: 'SECONDARY',
        label: 'Backup QR (Secondary)',
        upiId: rawSecondaryId,
        payeeName: (settings?.secondaryUpiPayeeName?.trim() || (rawSecondaryId === DEFAULT_SECONDARY_UPI_ID ? DEFAULT_SECONDARY_PAYEE_NAME : gymFallbackName)),
        qrImageUrl:
          settings?.secondaryUpiQrImageUrl === null
            ? null
            : settings?.secondaryUpiQrImageUrl?.trim() ||
              (rawSecondaryId === DEFAULT_SECONDARY_UPI_ID ? DEFAULT_SECONDARY_QR_IMAGE_URL : null),
      }
    : null;

  return {
    mode,
    upiConfigured: Boolean(primary || secondary),
    primary,
    secondary,
    supportWhatsapp: normalizeSupportWhatsappPhone(settings?.contactPhone),
    ...(options?.razorpay ? { razorpay: options.razorpay } : {}),
  };
}

/**
 * Builds NPCI-standard `upi://pay?...` URI using `%20` percent-encoding (not `+`)
 * so Android/iOS GPay, PhonePe, Paytm, and BHIM parsers recognize payee names reliably.
 */
export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  transactionNote?: string;
  transactionRef?: string;
}): string {
  const pairs: Array<[string, string]> = [
    ['pa', params.upiId.trim()],
    ['pn', (params.payeeName || 'Lakzee Fitness Studio').trim()],
    ['mc', '0000'],
    ['mode', '02'],
    ['purpose', '00'],
    ['am', Number(params.amountInr).toFixed(2)],
    ['cu', 'INR'],
  ];

  if (params.transactionNote?.trim()) {
    pairs.push(['tn', params.transactionNote.trim().slice(0, 60)]);
  }
  if (params.transactionRef?.trim()) {
    pairs.push(['tr', params.transactionRef.trim().slice(0, 35)]);
  }

  const query = pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `upi://pay?${query}`;
}
