import { logger } from '@/lib/logger';

/**
 * CR-020 C2 (ADR-039 §1): the sign-up bot check. The page's widget gives a token; the server asks Cloudflare
 * Turnstile whether it is good. A token works once and for five minutes.
 */
export interface BotCheck {
  verify(token: string): Promise<boolean>;
}

/** The `action` the page's widget is rendered with; a token made for something else does not pass. */
export const SIGN_UP_ACTION = 'sign_up';
const ORIGIN = 'https://challenges.cloudflare.com';

export class TurnstileBotCheck implements BotCheck {
  constructor(
    private readonly config: {
      secretKey: string;
      fetch: typeof fetch;
      /** Test-only origin replacing https://challenges.cloudflare.com (e2e fake). */
      upstreamOrigin?: string;
      timeoutMs?: number;
    },
  ) {}

  /**
   * Fails closed: no answer, or anything but a clear yes, is a no. The visitor's IP is not sent (it is optional, and
   * the privacy notice then needs no extra transfer). Neither the token nor the secret is ever logged.
   */
  async verify(token: string): Promise<boolean> {
    try {
      const res = await this.config.fetch(`${this.config.upstreamOrigin ?? ORIGIN}/turnstile/v0/siteverify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret: this.config.secretKey, response: token }),
        signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
        cache: 'no-store',
      });
      const body = (await res.json()) as { success?: unknown; action?: unknown; 'error-codes'?: unknown };
      const action = typeof body.action === 'string' && body.action !== '' ? body.action : null;
      if (res.ok && body.success === true && (action === null || action === SIGN_UP_ACTION)) return true;
      const codes = Array.isArray(body['error-codes'])
        ? body['error-codes'].filter((c): c is string => typeof c === 'string' && /^[a-z-]{1,64}$/u.test(c))
        : [];
      logger.info({ event: 'auth.bot_check_failed', codes });
      return false;
    } catch {
      logger.warn({ event: 'auth.bot_check_unavailable' });
      return false;
    }
  }
}
