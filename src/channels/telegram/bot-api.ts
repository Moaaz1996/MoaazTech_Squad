import { z } from 'zod';

/**
 * Minimal Telegram Bot API client (ADR-012): JSON POST to `https://api.telegram.org/bot<token>/<method>`.
 * Only the methods the app uses (sendMessage, answerCallbackQuery, editMessageReplyMarkup, editMessageText). Answers are
 * classified for RULE-044: 429 → rate limited with `parameters.retry_after`; 5xx, timeouts and network errors →
 * retryable; 403 (the owner blocked the bot) and other 4xx → permanent. The token is part of the URL, so URLs
 * and raw errors are never logged or returned.
 */
export interface BotApiConfig {
  token: string;
  fetch: typeof fetch;
  /** Test-only origin replacing https://api.telegram.org (e2e fake). */
  upstreamOrigin?: string;
  timeoutMs?: number;
}

export type BotApiResult<T> =
  | { ok: true; result: T }
  | { ok: false; kind: 'rate_limited'; retryAfterMs: number }
  | { ok: false; kind: 'retryable'; code: string }
  | { ok: false; kind: 'permanent'; code: string; description: string };

const ORIGIN = 'https://api.telegram.org';

const answerSchema = z.looseObject({
  ok: z.boolean(),
  result: z.unknown().optional(),
  error_code: z.number().optional(),
  description: z.string().optional(),
  parameters: z.looseObject({ retry_after: z.number().optional() }).optional(),
});

export class TelegramBotApi {
  constructor(private readonly config: BotApiConfig) {}

  async call<T>(method: string, params: Record<string, unknown>): Promise<BotApiResult<T>> {
    let res: Response;
    try {
      res = await this.config.fetch(
        `${this.config.upstreamOrigin ?? ORIGIN}/bot${this.config.token}/${method}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(this.config.timeoutMs ?? 10_000),
          cache: 'no-store',
        },
      );
    } catch {
      return { ok: false, kind: 'retryable', code: 'DELIVERY_FAILED' };
    }
    const parsed = answerSchema.safeParse(await res.json().catch(() => null));
    const answer = parsed.success ? parsed.data : null;
    if (res.ok && answer?.ok) return { ok: true, result: answer.result as T };
    const status = answer?.error_code ?? res.status;
    if (status === 429) {
      const seconds = answer?.parameters?.retry_after ?? Number(res.headers.get('retry-after'));
      return {
        ok: false,
        kind: 'rate_limited',
        retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 1000,
      };
    }
    if (status >= 500 || status === 0) return { ok: false, kind: 'retryable', code: 'DELIVERY_FAILED' };
    return {
      ok: false,
      kind: 'permanent',
      code: status === 403 ? 'CHANNEL_BLOCKED' : 'DELIVERY_FAILED',
      description: (answer?.description ?? '').slice(0, 200),
    };
  }
}
