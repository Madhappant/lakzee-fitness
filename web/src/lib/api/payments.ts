import { apiDownloadBlob, apiRequest } from "./config";
import {
  buildWhatsAppChatUrl,
  normalizeWhatsAppDigits as normalizeWhatsAppE164Digits,
} from "../whatsapp";
import type {
  ApiResponse,
  BranchPaymentConfig,
  CreatePaymentOrderResponse,
  InvoiceRecord,
  PaymentTransactionRecord,
  PublicRenewalContext,
  RenewalLinkResponse,
  SubscriptionRecord,
  UpiAccountSlot,
  UpiIntentResponse,
} from "./types";

export const fetchOnlinePayments = (filters?: {
  status?: string;
  method?: string;
  limit?: number;
}) => {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== "ALL") params.set("status", filters.status);
  if (filters?.method && filters.method !== "ALL") params.set("method", filters.method);
  if (filters?.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return apiRequest<ApiResponse<PaymentTransactionRecord[]>>(
    `/payments${qs ? `?${qs}` : ""}`,
    {},
    "Failed to fetch payment transactions"
  );
};

export const createRazorpayOrder = (payload: { memberId?: string; planId: string }) =>
  apiRequest<ApiResponse<CreatePaymentOrderResponse>>(
    "/payments/create-order",
    { method: "POST", body: payload },
    "Failed to initialize Razorpay order"
  );

export const verifyRazorpayPayment = (payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  method?: string;
}) =>
  apiRequest<
    ApiResponse<{
      alreadyCaptured: boolean;
      payment: PaymentTransactionRecord;
      subscription: SubscriptionRecord | null;
      invoice: InvoiceRecord | null;
    }>
  >(
    "/payments/verify",
    { method: "POST", body: payload },
    "Payment verification failed"
  );

export const createMemberRenewalLink = (
  memberId: string,
  payload?: { planId?: string; ttlHours?: number }
) =>
  apiRequest<ApiResponse<RenewalLinkResponse>>(
    `/payments/renewal-link/${encodeURIComponent(memberId)}`,
    { method: "POST", body: payload ?? {} },
    "Failed to generate renewal link"
  );

export const fetchPublicRenewalContext = (token: string) =>
  apiRequest<ApiResponse<PublicRenewalContext>>(
    `/payments/renewal/${encodeURIComponent(token)}`,
    { requireAuth: false, includeAuth: false },
    "Renewal link is invalid or has expired"
  );

export const createPublicRenewalOrder = (token: string, planId: string) =>
  apiRequest<ApiResponse<CreatePaymentOrderResponse>>(
    `/payments/renewal/${encodeURIComponent(token)}/create-order`,
    { method: "POST", body: { planId }, requireAuth: false, includeAuth: false },
    "Failed to create renewal payment order"
  );

export const verifyPublicRenewalPayment = (
  token: string,
  payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    method?: string;
  }
) =>
  apiRequest<
    ApiResponse<{
      alreadyCaptured: boolean;
      payment: PaymentTransactionRecord;
      subscription: SubscriptionRecord | null;
      invoice: InvoiceRecord | null;
    }>
  >(
    `/payments/renewal/${encodeURIComponent(token)}/verify`,
    { method: "POST", body: payload, requireAuth: false, includeAuth: false },
    "Failed to verify online payment"
  );

export const fetchBranchUpiConfig = () =>
  apiRequest<ApiResponse<BranchPaymentConfig>>(
    "/payments/upi/config",
    {},
    "Failed to load UPI payment configuration"
  );

export const createUpiIntent = (payload: {
  memberId?: string;
  planId: string;
  accountSlot?: UpiAccountSlot;
}) =>
  apiRequest<ApiResponse<UpiIntentResponse>>(
    "/payments/upi/intent",
    { method: "POST", body: payload },
    "Failed to initialize UPI QR payment"
  );

export const createPublicRenewalUpiIntent = (
  token: string,
  payload: { planId: string; accountSlot?: UpiAccountSlot }
) =>
  apiRequest<ApiResponse<UpiIntentResponse>>(
    `/payments/renewal/${encodeURIComponent(token)}/upi/intent`,
    { method: "POST", body: payload, requireAuth: false, includeAuth: false },
    "Failed to initialize UPI QR payment"
  );

export const submitUpiPayment = (payload: {
  memberId?: string;
  planId: string;
  utrNumber: string;
  upiAccountUsed?: UpiAccountSlot;
  notes?: string;
}) =>
  apiRequest<
    ApiResponse<{
      payment: PaymentTransactionRecord;
      status: "PENDING_VERIFICATION";
    }>
  >(
    "/payments/upi/submit",
    { method: "POST", body: payload },
    "Failed to submit UTR reference"
  );

export const submitPublicRenewalUpiPayment = (
  token: string,
  payload: {
    planId: string;
    utrNumber: string;
    upiAccountUsed?: UpiAccountSlot;
    notes?: string;
  }
) =>
  apiRequest<
    ApiResponse<{
      payment: PaymentTransactionRecord;
      status: "PENDING_VERIFICATION";
    }>
  >(
    `/payments/renewal/${encodeURIComponent(token)}/upi/submit`,
    { method: "POST", body: payload, requireAuth: false, includeAuth: false },
    "Failed to submit UTR reference"
  );

export const approveUpiPayment = (paymentId: string) =>
  apiRequest<
    ApiResponse<{
      alreadyCaptured: boolean;
      payment: PaymentTransactionRecord;
      subscription: SubscriptionRecord | null;
      invoice: InvoiceRecord | null;
    }>
  >(
    `/payments/upi/${encodeURIComponent(paymentId)}/approve`,
    { method: "POST" },
    "Failed to approve UPI payment"
  );

export const rejectUpiPayment = (paymentId: string, reason: string) =>
  apiRequest<ApiResponse<PaymentTransactionRecord>>(
    `/payments/upi/${encodeURIComponent(paymentId)}/reject`,
    { method: "POST", body: { reason } },
    "Failed to reject UPI submission"
  );

export const DEFAULT_STUDIO_WHATSAPP_DIGITS = "918072360246";
export const DEFAULT_STUDIO_PHONE_DISPLAY = "+91 80723 60246";

/**
 * Normalizes a phone string into bare E.164 digits accepted by wa.me (e.g. 918072360246).
 */
export function normalizeWhatsAppDigits(phone?: string | null): string {
  return normalizeWhatsAppE164Digits(phone, { requireIndianMobilePrefix: true });
}

export function buildPaymentWhatsAppShareUrl(params: {
  phone?: string | null;
  memberName: string;
  renewalUrl: string;
  planName?: string | null;
  pendingAmount?: number | null;
  gymName?: string | null;
}): string {
  const lines = [
    `Hi ${params.memberName},`,
    params.pendingAmount && params.pendingAmount > 0
      ? `Your membership payment of *Rs. ${params.pendingAmount.toLocaleString("en-IN")}*${params.planName ? ` (${params.planName})` : ""} is due.`
      : `Renew your membership at *${params.gymName || "Lakzee Fitness Studio"}* using GPay / PhonePe / Paytm (₹0 fee):`,
    ``,
    `Tap here to scan QR or pay directly via GPay / PhonePe:`,
    params.renewalUrl,
    ``,
    `After paying, enter your 12-digit UTR number on that page for instant activation.`,
  ];

  return buildWhatsAppChatUrl(lines.join("\n"), params.phone, {
    requireIndianMobilePrefix: true,
  });
}

export function buildStudioSupportWhatsAppUrl(params?: {
  studioWhatsapp?: string | null;
  memberName?: string | null;
  memberCode?: string | null;
  planName?: string | null;
  amountInr?: number | null;
  utrNumber?: string | null;
  accountUsed?: string | null;
  customMessage?: string;
}): string {
  const digits = normalizeWhatsAppDigits(params?.studioWhatsapp) || DEFAULT_STUDIO_WHATSAPP_DIGITS;

  if (params?.customMessage) {
    return buildWhatsAppChatUrl(params.customMessage, digits);
  }

  const lines = [
    `Hi Lakzee Fitness Team,`,
    params?.utrNumber
      ? `I have completed my membership UPI payment. Please verify & activate:`
      : `I need help with my gym membership / payment:`,
    params?.memberName
      ? `Member: ${params.memberName}${params.memberCode ? ` (#${params.memberCode})` : ""}`
      : "",
    params?.planName ? `Plan: ${params.planName}` : "",
    params?.amountInr ? `Amount: Rs. ${Number(params.amountInr).toLocaleString("en-IN")}` : "",
    params?.accountUsed ? `QR Paid: ${params.accountUsed}` : "",
    params?.utrNumber ? `UTR / Ref ID: ${params.utrNumber}` : "",
  ].filter(Boolean);

  return buildWhatsAppChatUrl(lines.join("\n"), digits);
}

export async function downloadPaymentReceipt(paymentId: string, filename?: string): Promise<void> {
  return apiDownloadBlob(`/payments/${encodeURIComponent(paymentId)}/receipt`, {
    filename,
    fallbackFilename: `Receipt-${paymentId.slice(0, 8)}.pdf`,
    fallbackMessage: "Failed to download receipt PDF",
  });
}

export async function downloadPublicRenewalReceipt(
  token: string,
  paymentId: string,
  filename?: string
): Promise<void> {
  return apiDownloadBlob(
    `/payments/renewal/${encodeURIComponent(token)}/receipt/${encodeURIComponent(paymentId)}`,
    {
      requireAuth: false,
      includeAuth: false,
      redirectOnUnauthorized: false,
      filename,
      fallbackFilename: `Receipt-${paymentId.slice(0, 8)}.pdf`,
      fallbackMessage: "Failed to download receipt PDF",
    }
  );
}
