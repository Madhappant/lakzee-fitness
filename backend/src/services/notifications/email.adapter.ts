import crypto from 'crypto';
import nodemailer from 'nodemailer';
import {
  DeliveryAttemptResult,
  EmailProviderAdapter,
  PaymentConfirmationContext,
  ReminderTemplateContext,
} from './messaging.types';
import {
  executeWithRetry,
  isTransientHttpStatus,
  PermanentDeliveryError,
  TransientDeliveryError,
} from './retry';
import { renderExpiryReminderEmail, renderPaymentReceiptEmail } from './templates';

/**
 * Resend REST API email adapter with exponential backoff retries.
 */
export class ResendEmailAdapter implements EmailProviderAdapter {
  readonly providerName = 'resend';
  private readonly apiKey: string;
  private readonly fromAddress: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: { apiKey?: string; from?: string; fetchImpl?: typeof fetch } = {}) {
    this.apiKey = (config.apiKey ?? process.env.RESEND_API_KEY ?? '').trim();
    this.fromAddress = (
      config.from ??
      process.env.EMAIL_FROM ??
      'Lakzee Fitness Studio <notifications@lakzee.fit>'
    ).trim();
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async sendReminderEmail(ctx: ReminderTemplateContext): Promise<DeliveryAttemptResult> {
    if (!this.isConfigured()) {
      throw new PermanentDeliveryError('RESEND_API_KEY is not configured.');
    }
    if (!ctx.email) {
      throw new PermanentDeliveryError('Member does not have an email address.');
    }

    const rendered = renderExpiryReminderEmail(ctx);

    const { result } = await executeWithRetry(async () => {
      let response: Response;
      try {
        response = await this.fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: this.fromAddress,
            to: [ctx.email],
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
          }),
          signal: AbortSignal.timeout(8000),
        });
      } catch (err) {
        throw new TransientDeliveryError(err instanceof Error ? err.message : 'Resend network error');
      }

      const json = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!response.ok) {
        const msg = json?.message || `Resend API returned HTTP ${response.status}`;
        if (isTransientHttpStatus(response.status)) {
          throw new TransientDeliveryError(msg, response.status);
        }
        throw new PermanentDeliveryError(msg, response.status);
      }

      return json.id ?? null;
    });

    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: result,
    };
  }

  async sendPaymentReceiptEmail(ctx: PaymentConfirmationContext): Promise<DeliveryAttemptResult> {
    if (!this.isConfigured()) {
      throw new PermanentDeliveryError('RESEND_API_KEY is not configured.');
    }
    if (!ctx.email) {
      throw new PermanentDeliveryError('Member does not have an email address.');
    }

    const rendered = renderPaymentReceiptEmail(ctx);
    const attachments = ctx.pdfBuffer
      ? [
          {
            filename: ctx.pdfFilename || `Receipt-${ctx.invoiceNumber}.pdf`,
            content: ctx.pdfBuffer.toString('base64'),
          },
        ]
      : undefined;

    const { result } = await executeWithRetry(async () => {
      let response: Response;
      try {
        response = await this.fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: this.fromAddress,
            to: [ctx.email],
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            ...(attachments ? { attachments } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (err) {
        throw new TransientDeliveryError(err instanceof Error ? err.message : 'Resend network error');
      }

      const json = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!response.ok) {
        const msg = json?.message || `Resend API returned HTTP ${response.status}`;
        if (isTransientHttpStatus(response.status)) {
          throw new TransientDeliveryError(msg, response.status);
        }
        throw new PermanentDeliveryError(msg, response.status);
      }

      return json.id ?? null;
    });

    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: result,
    };
  }
}

/**
 * Nodemailer SMTP email adapter compatible with any standard SMTP relay.
 */
export class NodemailerSmtpAdapter implements EmailProviderAdapter {
  readonly providerName = 'smtp-nodemailer';
  private readonly host: string;
  private readonly port: number;
  private readonly secure: boolean;
  private readonly user: string;
  private readonly pass: string;
  private readonly fromAddress: string;

  constructor(
    config: {
      host?: string;
      port?: number;
      secure?: boolean;
      user?: string;
      pass?: string;
      from?: string;
    } = {}
  ) {
    const rawHost = (config.host ?? process.env.SMTP_HOST ?? '').trim();
    this.user = (config.user ?? process.env.SMTP_USER ?? '').trim();
    this.pass = (config.pass ?? process.env.SMTP_PASS ?? '').trim();
    this.host =
      rawHost ||
      (config.host === undefined && /@(gmail|googlemail)\.com$/i.test(this.user) ? 'smtp.gmail.com' : '');
    this.port = config.port ?? Number(process.env.SMTP_PORT || 587);
    this.secure = config.secure ?? (String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || this.port === 465);
    const defaultFrom = this.user.includes('@')
      ? `Lakzee Fitness Studio <${this.user}>`
      : 'Lakzee Fitness Studio <notifications@lakzee.fit>';
    this.fromAddress = (
      config.from ??
      (process.env.EMAIL_FROM?.trim() || defaultFrom)
    ).trim();
  }

  isConfigured(): boolean {
    if (!this.host) return false;
    const normalized = this.host.toLowerCase();
    const isLocalRelay =
      normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
    if (isLocalRelay) return true;
    return Boolean(this.user && this.pass);
  }

  async sendReminderEmail(ctx: ReminderTemplateContext): Promise<DeliveryAttemptResult> {
    if (!this.isConfigured()) {
      throw new PermanentDeliveryError('SMTP_HOST / SMTP_USER / SMTP_PASS are not configured.');
    }
    if (!ctx.email) {
      throw new PermanentDeliveryError('Member does not have an email address.');
    }

    const transporter = nodemailer.createTransport({
      host: this.host,
      port: this.port,
      secure: this.secure,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10_000,
      ...(this.user && this.pass ? { auth: { user: this.user, pass: this.pass } } : {}),
    });

    const rendered = renderExpiryReminderEmail(ctx);
    const { result } = await executeWithRetry(async () => {
      try {
        const info = await transporter.sendMail({
          from: this.fromAddress,
          to: ctx.email!,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
        return info?.messageId ?? null;
      } catch (err: any) {
        const code = typeof err?.responseCode === 'number' ? err.responseCode : undefined;
        if (code && code >= 500 && code < 550) {
          throw new PermanentDeliveryError(err.message || 'SMTP permanent rejection', code);
        }
        throw new TransientDeliveryError(err?.message || 'SMTP transient error', code);
      }
    });

      return {
        status: 'SENT',
        provider: this.providerName,
        providerMessageId: result,
      };
  }

  async sendPaymentReceiptEmail(ctx: PaymentConfirmationContext): Promise<DeliveryAttemptResult> {
    if (!this.isConfigured()) {
      throw new PermanentDeliveryError('SMTP_HOST / SMTP_USER / SMTP_PASS are not configured.');
    }
    if (!ctx.email) {
      throw new PermanentDeliveryError('Member does not have an email address.');
    }

    const transporter = nodemailer.createTransport({
      host: this.host,
      port: this.port,
      secure: this.secure,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10_000,
      ...(this.user && this.pass ? { auth: { user: this.user, pass: this.pass } } : {}),
    });

    const rendered = renderPaymentReceiptEmail(ctx);
    const { result } = await executeWithRetry(async () => {
      try {
        const info = await transporter.sendMail({
          from: this.fromAddress,
          to: ctx.email!,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          ...(ctx.pdfBuffer
            ? {
                attachments: [
                  {
                    filename: ctx.pdfFilename || `Receipt-${ctx.invoiceNumber}.pdf`,
                    content: ctx.pdfBuffer,
                    contentType: 'application/pdf',
                  },
                ],
              }
            : {}),
        });
        return info?.messageId ?? null;
      } catch (err: any) {
        const code = typeof err?.responseCode === 'number' ? err.responseCode : undefined;
        if (code && code >= 500 && code < 550) {
          throw new PermanentDeliveryError(err.message || 'SMTP permanent rejection', code);
        }
        throw new TransientDeliveryError(err?.message || 'SMTP transient error', code);
      }
    });

    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: result,
    };
  }
}

/**
 * Google Apps Script HTTPS email relay adapter reusing GOOGLE_SCRIPT_URL / GOOGLE_SCRIPT_SECRET
 * so Render deployments without outbound SMTP still deliver automated reminder & receipt emails.
 */
export class GoogleAppsScriptEmailAdapter implements EmailProviderAdapter {
  readonly providerName = 'google-apps-script';
  private readonly scriptUrl: string;
  private readonly scriptSecret: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: { scriptUrl?: string; scriptSecret?: string; fetchImpl?: typeof fetch } = {}) {
    this.scriptUrl = (config.scriptUrl ?? process.env.GOOGLE_SCRIPT_URL ?? '').trim();
    this.scriptSecret = (config.scriptSecret ?? process.env.GOOGLE_SCRIPT_SECRET ?? '').trim();
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  isConfigured(): boolean {
    return /^https?:\/\//i.test(this.scriptUrl);
  }

  private async postScriptEmail(payload: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<string | null> {
    const { result } = await executeWithRetry(async () => {
      let response: Response;
      try {
        response = await this.fetchImpl(this.scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: this.scriptSecret,
            to: payload.to,
            subject: payload.subject,
            html: payload.html,
            text: payload.text,
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch (err) {
        throw new TransientDeliveryError(err instanceof Error ? err.message : 'Google Script network error');
      }

      const rawText = await response.text().catch(() => '');
      let parsed: { error?: string; messageId?: string; id?: string } = {};
      try {
        parsed = rawText ? (JSON.parse(rawText) as { error?: string; messageId?: string; id?: string }) : {};
      } catch {
        parsed = {};
      }

      if (!response.ok) {
        const msg = parsed?.error || `Google Apps Script email relay returned HTTP ${response.status}`;
        if (isTransientHttpStatus(response.status)) {
          throw new TransientDeliveryError(msg, response.status);
        }
        throw new PermanentDeliveryError(msg, response.status);
      }

      if (parsed?.error) {
        throw new PermanentDeliveryError(`Google Apps Script error: ${parsed.error}`);
      }

      return parsed?.messageId ?? parsed?.id ?? `gas-${crypto.randomUUID().slice(0, 12)}`;
    });

    return result;
  }

  async sendReminderEmail(ctx: ReminderTemplateContext): Promise<DeliveryAttemptResult> {
    if (!this.isConfigured()) {
      throw new PermanentDeliveryError('GOOGLE_SCRIPT_URL is not configured.');
    }
    if (!ctx.email) {
      throw new PermanentDeliveryError('Member does not have an email address.');
    }

    const rendered = renderExpiryReminderEmail(ctx);
    const id = await this.postScriptEmail({
      to: ctx.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: id,
    };
  }

  async sendPaymentReceiptEmail(ctx: PaymentConfirmationContext): Promise<DeliveryAttemptResult> {
    if (!this.isConfigured()) {
      throw new PermanentDeliveryError('GOOGLE_SCRIPT_URL is not configured.');
    }
    if (!ctx.email) {
      throw new PermanentDeliveryError('Member does not have an email address.');
    }

    const rendered = renderPaymentReceiptEmail(ctx);
    const id = await this.postScriptEmail({
      to: ctx.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: id,
    };
  }
}

export class DryRunEmailAdapter implements EmailProviderAdapter {
  readonly providerName = 'dry-run-email';

  isConfigured(): boolean {
    return true;
  }

  async sendReminderEmail(ctx: ReminderTemplateContext): Promise<DeliveryAttemptResult> {
    renderExpiryReminderEmail(ctx);
    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: `dry-mail-${crypto.randomUUID().slice(0, 12)}`,
      dryRun: true,
    };
  }

  async sendPaymentReceiptEmail(ctx: PaymentConfirmationContext): Promise<DeliveryAttemptResult> {
    renderPaymentReceiptEmail(ctx);
    return {
      status: 'SENT',
      provider: this.providerName,
      providerMessageId: `dry-rcpt-${crypto.randomUUID().slice(0, 12)}`,
      dryRun: true,
    };
  }
}

export function createEmailAdapter(options: { dryRun?: boolean } = {}): EmailProviderAdapter {
  if (options.dryRun) {
    return new DryRunEmailAdapter();
  }
  const provider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const resend = new ResendEmailAdapter();
  const smtp = new NodemailerSmtpAdapter();
  const script = new GoogleAppsScriptEmailAdapter();

  if (provider === 'resend') {
    if (resend.isConfigured()) return resend;
    if (smtp.isConfigured()) return smtp;
    if (script.isConfigured()) return script;
    return resend;
  }

  if (provider === 'script' || provider === 'google-script') {
    if (script.isConfigured()) return script;
    if (resend.isConfigured()) return resend;
    if (smtp.isConfigured()) return smtp;
    return script;
  }

  if (provider === 'smtp') {
    if (smtp.isConfigured()) return smtp;
    if (resend.isConfigured()) return resend;
    if (script.isConfigured()) return script;
    return smtp;
  }

  if (resend.isConfigured()) return resend;
  if (smtp.isConfigured()) return smtp;
  if (script.isConfigured()) return script;
  return smtp;
}
