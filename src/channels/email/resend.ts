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

export class ResendEmailAdapter implements ChannelAdapter {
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
}
