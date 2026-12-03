"use client";

export interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayPaymentFailedEvent {
  error?: {
    description?: string;
    reason?: string;
    code?: string;
  };
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: Record<string, string>;
  notes?: Record<string, string>;
  theme?: { color?: string; backdrop_color?: string };
  config?: Record<string, unknown>;
  handler: (resp: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => {
      open: () => void;
      on?: (event: string, cb: (resp: RazorpayPaymentFailedEvent) => void) => void;
    };
  }
}

export async function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (window.Razorpay) return true;

  return new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Opens Razorpay Standard Checkout with native UPI (GPay, PhonePe, Paytm, BHIM) prioritized first.
 */
export async function openRazorpayCheckout(params: {
  keyId: string;
  orderId: string;
  amountInPaise: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name?: string; email?: string | null; contact?: string | null };
  notes?: Record<string, string>;
  onSuccess: (response: RazorpaySuccessResponse) => void | Promise<void>;
  onFailure: (message: string) => void;
  onDismiss?: () => void;
}): Promise<void> {
  const keyId = (params.keyId || "").trim();
  if (!keyId) {
    params.onFailure(
      "Razorpay API Key ID is missing on the server. Please configure RAZORPAY_KEY_ID in backend environment variables."
    );
    return;
  }

  const loaded = await loadRazorpayCheckoutScript();
  if (!loaded || !window.Razorpay) {
    params.onFailure("Could not load Razorpay Checkout. Check your connection or CSP settings.");
    return;
  }

  const cleanPhone = (params.prefill.contact || "").replace(/[^\d+]/g, "");
  const sanitizedPrefill: Record<string, string> = {};
  if (params.prefill.name?.trim()) sanitizedPrefill.name = params.prefill.name.trim();
  if (params.prefill.email?.trim()) sanitizedPrefill.email = params.prefill.email.trim();
  if (cleanPhone.length >= 10) sanitizedPrefill.contact = cleanPhone;

  try {
    const rzp = new window.Razorpay({
      key: keyId,
      amount: params.amountInPaise,
      currency: params.currency || "INR",
      name: params.name,
      description: params.description,
      order_id: params.orderId,
      prefill: sanitizedPrefill,
      notes: params.notes || {},
      theme: {
        color: "#DBA12C",
        backdrop_color: "#0A0A0C",
      },
      config: {
        display: {
          blocks: {
            upi_block: {
              name: "Pay Instantly via UPI (GPay, PhonePe, Paytm)",
              instruments: [{ method: "upi" }],
            },
          },
          sequence: ["block.upi_block"],
          preferences: { show_default_blocks: true },
        },
      },
      handler: (resp: RazorpaySuccessResponse) => {
        void params.onSuccess(resp);
      },
      modal: {
        ondismiss: () => {
          params.onDismiss?.();
        },
      },
    });

    if (typeof rzp.on === "function") {
      rzp.on("payment.failed", (resp: RazorpayPaymentFailedEvent) => {
        params.onFailure(resp?.error?.description || "Payment was declined or failed at Razorpay.");
      });
    }

    rzp.open();
  } catch (err: unknown) {
    params.onFailure(
      err instanceof Error && err.message ? err.message : "Unable to open Razorpay payment checkout window."
    );
  }
}
