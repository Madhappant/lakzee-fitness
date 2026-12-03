const DEFAULT_WHATSAPP_COUNTRY_CODE = "91";

export interface NormalizeWhatsAppOptions {
  /** Require Indian mobile prefix (6-9) when given a 10-digit national number. */
  requireIndianMobilePrefix?: boolean;
}

/**
 * Normalizes a phone string into bare E.164 digits accepted by https://wa.me/
 * (e.g. "918072360246"). Returns an empty string when invalid.
 */
export function normalizeWhatsAppDigits(
  phone?: string | null,
  options: NormalizeWhatsAppOptions = {}
): string {
  const digitsRaw = String(phone || "").replace(/\D/g, "");
  if (digitsRaw.length === 10) {
    if (options.requireIndianMobilePrefix && !/^[6-9]/.test(digitsRaw)) {
      return "";
    }
    return `${DEFAULT_WHATSAPP_COUNTRY_CODE}${digitsRaw}`;
  }
  if (digitsRaw.length >= 11 && digitsRaw.length <= 15) {
    return digitsRaw;
  }
  return "";
}

/**
 * Builds a https://wa.me link targeting a specific E.164 phone (or bare composer when absent).
 */
export function buildWhatsAppChatUrl(
  message: string,
  phone?: string | null,
  options?: NormalizeWhatsAppOptions
): string {
  const digits = normalizeWhatsAppDigits(phone, options);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
