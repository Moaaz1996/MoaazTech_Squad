import { intlLocaleOf } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import type {
  SecurityCodeMail,
  SecurityCodeMailer,
  SecurityCodeMailResult,
  ServiceMail,
  SignUpNoticeMail,
} from '@/modules/auth';
import type { ChannelAdapter, RenderedNotification, SendResult } from '@/modules/notifications';

/**
 * EmailAdapter on Resend's REST API (ADR-011, ADR-015): `POST /emails` with the delivery id as the
 * Idempotency-Key, so a retried job never sends twice. Mails carry the notification title and a link to the
 * app only (no chat, document or KB content). 429, 5xx and network errors are retryable (RULE-044); other
 * 4xx answers (bad sender, unverified domain, invalid address) are permanent.
 */
export interface ResendConfig {
  apiKey: string;
  from: string;
  fetch: typeof fetch;
  /** Test-only origin replacing https://api.resend.com (e2e fake). */
  upstreamOrigin?: string;
  timeoutMs?: number;
}

const ORIGIN = 'https://api.resend.com';

/** design-system.md §2 light values (mail clients ignore CSS variables and dark themes vary). */
const INK = '#16152b';
const ACCENT = '#6d4aff';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function renderEmail(message: RenderedNotification): { subject: string; text: string; html: string } {
  const dir = message.language === 'ar' ? 'rtl' : 'ltr';
  const link = message.link;
  const text = [message.title, '', link ? `${message.openLabel}: ${link}` : '', '', message.footer]
    .filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')
    .trim();
  // CR-011 D-6: the text wordmark (always left to right, no image) and the violet accent of the design system.
  const html =
    `<!doctype html><html lang="${message.language}" dir="${dir}"><body style="font-family:sans-serif;color:${INK}">` +
    `<p dir="ltr" style="margin:0 0 16px;font-size:18px;font-weight:700;color:${INK}">MoaazTech ` +
    `<span style="color:${ACCENT}">Squad</span></p>` +
    `<p style="font-size:16px"><strong>${escapeHtml(message.title)}</strong></p>` +
    (link
      ? `<p><a href="${escapeHtml(link)}" style="color:${ACCENT};font-weight:600">${escapeHtml(message.openLabel)}</a></p>`
      : '') +
    `<p style="color:#555;font-size:12px">${escapeHtml(message.footer)}</p></body></html>`;
  return { subject: message.title, text, html };
}

/**
 * CR-017 security-code e-mail (RULE-090, RULE-094, CR-017 §3.5): says what the code is for and when it expires (in
 * the owner's time zone), holds no link, and the subject never holds the code. Plain text and a minimal HTML copy.
 */
export function renderSecurityCodeEmail(mail: SecurityCodeMail): {
  subject: string;
  text: string;
  html: string;
} {
  const t = messagesFor(mail.language).securityCodeEmail;
  const time = new Intl.DateTimeFormat(intlLocaleOf(mail.language), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: mail.timeZone,
  }).format(mail.expiresAt);
  const fill = (text: string) =>
    text.replace('{purpose}', t.purpose[mail.purpose]).replace('{time}', time).replace('{code}', mail.code);
  const notYou =
    mail.purpose === 'password_reset' || mail.purpose === 'staff_reset'
      ? t.notYouReset
      : mail.purpose === 'sign_up'
        ? t.notYouSignUp
        : mail.purpose === 'staff_setup'
          ? t.notYouStaffSetup
          : t.notYou;
  const lines = [fill(t.body), '', notYou, '', t.footer];
  const dir = mail.language === 'ar' ? 'rtl' : 'ltr';
  const html =
    `<!doctype html><html lang="${mail.language}" dir="${dir}"><body style="font-family:sans-serif;color:${INK}">` +
    `<p dir="ltr" style="margin:0 0 16px;font-size:18px;font-weight:700;color:${INK}">MoaazTech ` +
    `<span style="color:${ACCENT}">Squad</span></p>` +
    `<p style="font-size:16px">${escapeHtml(fill(t.body))}</p>` +
    `<p>${escapeHtml(notYou)}</p>` +
    `<p style="color:#555;font-size:12px">${escapeHtml(t.footer)}</p></body></html>`;
  return { subject: t.subject[mail.purpose], text: lines.join('\n'), html };
}

/** CR-020 C2 (EC-170): someone tried to sign up with an address that already has a login. No link, no code. */
export function renderSignUpNotice(mail: SignUpNoticeMail): { subject: string; text: string; html: string } {
  const t = messagesFor(mail.language).signUpNoticeEmail;
  const dir = mail.language === 'ar' ? 'rtl' : 'ltr';
  const html =
    `<!doctype html><html lang="${mail.language}" dir="${dir}"><body style="font-family:sans-serif;color:${INK}">` +
    `<p dir="ltr" style="margin:0 0 16px;font-size:18px;font-weight:700;color:${INK}">MoaazTech ` +
    `<span style="color:${ACCENT}">Squad</span></p>` +
    `<p style="font-size:16px">${escapeHtml(t.body)}</p>` +
    `<p>${escapeHtml(t.itWasYou)}</p><p>${escapeHtml(t.notYou)}</p>` +
    `<p style="color:#555;font-size:12px">${escapeHtml(t.footer)}</p></body></html>`;
  return { subject: t.subject, text: [t.body, '', t.itWasYou, '', t.notYou, '', t.footer].join('\n'), html };
}

/** CR-020 C2b: invitation, end of a membership, alert of a login without an account. */
export function renderServiceMail(mail: ServiceMail): { subject: string; text: string; html: string } {
  const dir = mail.language === 'ar' ? 'rtl' : 'ltr';
  const { link } = mail;
  const text = [
    ...mail.paragraphs.flatMap((p) => [p, '']),
    ...(link ? [`${link.label}: ${link.url}`, ''] : []),
    mail.footer,
  ].join('\n');
  const html =
    `<!doctype html><html lang="${mail.language}" dir="${dir}"><body style="font-family:sans-serif;color:${INK}">` +
    `<p dir="ltr" style="margin:0 0 16px;font-size:18px;font-weight:700;color:${INK}">MoaazTech ` +
    `<span style="color:${ACCENT}">Squad</span></p>` +
    mail.paragraphs.map((p) => `<p dir="auto" style="font-size:16px">${escapeHtml(p)}</p>`).join('') +
    (link
      ? `<p><a href="${escapeHtml(link.url)}" style="color:${ACCENT};font-weight:600">${escapeHtml(link.label)}</a></p>`
      : '') +
    `<p style="color:#555;font-size:12px">${escapeHtml(mail.footer)}</p></body></html>`;
  return { subject: mail.subject, text, html };
}

export class ResendEmailAdapter implements ChannelAdapter, SecurityCodeMailer {
  readonly channel = 'email' as const;
  readonly capabilities = { maxTextLength: 100_000, supportsButtons: false };

  constructor(private readonly config: ResendConfig) {}

  async send(message: RenderedNotification, to: { email: string | null }): Promise<SendResult> {
    if (!to.email) return { status: 'permanent', code: 'EMAIL_NOT_VERIFIED' };
    const { subject, text, html } = renderEmail(message);
    let res: Response;
    try {
      res = await this.config.fetch(`${this.config.upstreamOrigin ?? ORIGIN}/emails`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.config.apiKey}`,
          'content-type': 'application/json',
          'idempotency-key': `msq-delivery-${message.deliveryId}`,
        },
        body: JSON.stringify({ from: this.config.from, to: [to.email], subject, text, html }),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
        cache: 'no-store',
      });
    } catch {
      return { status: 'retryable', code: 'DELIVERY_FAILED' };
    }
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as { id?: unknown };
      return { status: 'ok', providerMessageId: typeof body.id === 'string' ? body.id : undefined };
    }
    if (res.status === 429 || res.status >= 500 || res.status === 409) {
      // 409 concurrent_idempotent_requests: the same send is still in progress; try again later.
      const retryAfter = Number(res.headers.get('retry-after'));
      return {
        status: 'retryable',
        code: 'DELIVERY_FAILED',
        retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
      };
    }
    return { status: 'permanent', code: 'DELIVERY_FAILED' };
  }

  /**
   * CR-017 (ADR-011 amendment §1): one security code, sent at once (10-second time-out, no retry; the code row id is
   * the Idempotency-Key). Any failure is `{ ok: false }`: the body, the address and the provider's answer are never
   * logged or passed on (RULE-094).
   */
  async sendSecurityCode(mail: SecurityCodeMail): Promise<SecurityCodeMailResult> {
    return this.sendNow(mail.to, `msq-code-${mail.idempotencyKey}`, renderSecurityCodeEmail(mail));
  }

  /** CR-020 C2 (EC-170): sent once, with the same rules as a code mail (nothing of it is ever logged). */
  async sendSignUpNotice(mail: SignUpNoticeMail): Promise<SecurityCodeMailResult> {
    return this.sendNow(mail.to, `msq-sign-up-notice-${mail.idempotencyKey}`, renderSignUpNotice(mail));
  }

  /** CR-020 C2b: sent at once like a code; an invitation's link is never logged (SEC-077). */
  async sendServiceMail(mail: ServiceMail): Promise<SecurityCodeMailResult> {
    return this.sendNow(mail.to, `msq-service-${mail.idempotencyKey}`, renderServiceMail(mail));
  }

  private async sendNow(
    to: string,
    idempotencyKey: string,
    { subject, text, html }: { subject: string; text: string; html: string },
  ): Promise<SecurityCodeMailResult> {
    try {
      const res = await this.config.fetch(`${this.config.upstreamOrigin ?? ORIGIN}/emails`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.config.apiKey}`,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify({ from: this.config.from, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(10_000),
        cache: 'no-store',
      });
      if (!res.ok) return { ok: false };
      const body = (await res.json().catch(() => ({}))) as { id?: unknown };
      return { ok: true, providerId: typeof body.id === 'string' ? body.id.slice(0, 200) : undefined };
    } catch {
      return { ok: false };
    }
  }
}
