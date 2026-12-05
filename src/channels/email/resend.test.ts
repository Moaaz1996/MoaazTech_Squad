import { describe, expect, it } from 'vitest';

import type { RenderedNotification } from '@/modules/notifications';

import { ResendEmailAdapter, renderEmail } from './resend';

const message: RenderedNotification = {
  accountId: '00000000-0000-4000-8000-000000000009',
  body: 'Chat content that must never be e-mailed',
  source: null,
  notificationId: '00000000-0000-4000-8000-000000000001',
  deliveryId: '00000000-0000-4000-8000-000000000002',
  type: 'system_alert',
  title: 'AI key rejected <Anthropic>',
  link: 'https://msq.test/en/settings/ai',
  language: 'en',
  footer: 'Footer text.',
  openLabel: 'Open in MoaazTech Squad',
};

function fakeFetch(responses: (() => Response)[], calls: Request[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    calls.push(new Request(url, init));
    const next = responses.shift();
    if (!next) throw new TypeError('network down');
    return next();
  }) as unknown as typeof fetch;
}

describe('US-040 EmailAdapter (Resend, ADR-011)', () => {
  it('sends title and link only, with the delivery id as idempotency key', async () => {
    const calls: Request[] = [];
    const adapter = new ResendEmailAdapter({
      apiKey: 'test-only-key',
      from: 'Squad <alerts@example.test>',
      fetch: fakeFetch([() => Response.json({ id: 'email_123' })], calls),
    });
    const result = await adapter.send(message, { email: 'owner@example.test' });
    expect(result).toEqual({ status: 'ok', providerMessageId: 'email_123' });
    const req = calls[0]!;
    expect(req.url).toBe('https://api.resend.com/emails');
    expect(req.headers.get('idempotency-key')).toBe(`msq-delivery-${message.deliveryId}`);
    expect(req.headers.get('authorization')).toBe('Bearer test-only-key');
    const body = (await req.json()) as { to: string[]; subject: string; text: string; html: string };
    expect(body.to).toEqual(['owner@example.test']);
    expect(body.subject).toBe(message.title);
    expect(body.text).toContain('https://msq.test/en/settings/ai');
    expect(body.html).toContain('AI key rejected &#60;Anthropic&#62;');
    // ADR-011: the in-app body (chat content) never goes into an e-mail.
    expect(JSON.stringify(body)).not.toContain('Chat content');
  });

  it('RULE-044 429, 5xx and network errors are retryable; other 4xx are permanent', async () => {
    const adapter = (r: () => Response) =>
      new ResendEmailAdapter({ apiKey: 'k', from: 'f@example.test', fetch: fakeFetch([r]) });
    const to = { email: 'owner@example.test' };
    expect(
      await adapter(() => new Response('', { status: 429, headers: { 'retry-after': '30' } })).send(
        message,
        to,
      ),
    ).toEqual({ status: 'retryable', code: 'DELIVERY_FAILED', retryAfterMs: 30_000 });
    expect((await adapter(() => new Response('', { status: 503 })).send(message, to)).status).toBe(
      'retryable',
    );
    expect((await adapter(() => new Response('', { status: 422 })).send(message, to)).status).toBe(
      'permanent',
    );
    const down = new ResendEmailAdapter({ apiKey: 'k', from: 'f@example.test', fetch: fakeFetch([]) });
    expect((await down.send(message, to)).status).toBe('retryable');
    expect((await down.send(message, { email: null })).status).toBe('permanent');
  });

  it('renders Arabic mails right-to-left', () => {
    const mail = renderEmail({ ...message, language: 'ar', title: 'تنبيه', link: null });
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.text).toBe('تنبيه\n\nFooter text.');
  });

  it('CR-011 D-6 NFR-022 the header shows the text wordmark left to right and links use the violet accent', () => {
    const mail = renderEmail({ ...message, language: 'ar', title: 'تنبيه' });
    expect(mail.html).toContain('<p dir="ltr"');
    expect(mail.html).toMatch(/MoaazTech <span style="color:#6d4aff">Squad<\/span>/);
    expect(mail.html).toMatch(/<a href="[^"]+" style="color:#6d4aff;font-weight:600">/);
    expect(mail.html).not.toContain('<img');
  });
});
