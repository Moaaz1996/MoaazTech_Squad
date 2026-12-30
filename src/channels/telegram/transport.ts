import { sha256Hex } from '@/lib/crypto/hash';
import type { Db } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import { consumeToken, type RateLimitRule } from '@/lib/rate-limit';
import type { Clock } from '@/lib/time/clock';
import type { TelegramOutgoing, TelegramTransport } from '@/modules/channels';
import type { SendResult } from '@/modules/notifications';

import type { TelegramBotApi } from './bot-api';
import { htmlToPlain, renderParts } from './render';

/**
 * Telegram transport (ADR-012, ADR-015, RULE-044, RULE-045). Rate limits are Postgres token buckets shared by
 * every serverless instance: ≤ 1 message per second per chat and ≤ 25 per second overall (Telegram's limits are
 * about 1/s per chat and 30/s per bot). A send waits for its slot, and for a 429 `retry_after`, up to `maxWaitMs`;
 * a longer wait returns `retryable` with the wait, so the delivery job is retried later (RULE-044).
 */
export interface TransportDeps {
  api: TelegramBotApi;
  db: Db;
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
  /** Longest wait inside one send (default 10 s; the job retries after longer ones). */
  maxWaitMs?: number;
  perChat?: RateLimitRule;
  global?: RateLimitRule;
}

export const PER_CHAT_LIMIT: RateLimitRule = { limit: 1, windowSeconds: 1 };
export const GLOBAL_LIMIT: RateLimitRule = { limit: 25, windowSeconds: 1 };

interface SentMessage {
  message_id: number;
}

export class TelegramBotTransport implements TelegramTransport {
  constructor(private readonly deps: TransportDeps) {}

  private get maxWaitMs(): number {
    return this.deps.maxWaitMs ?? 10_000;
  }

  /** Waits for a send slot; returns the wait still needed when it would exceed the budget. */
  private async slot(chatId: string, budget: { waited: number }): Promise<number | null> {
    const { db, clock, sleep } = this.deps;
    // Keys hold a hash of the chat id, never the id itself.
    const buckets: [string, RateLimitRule][] = [
      [`tg:chat:${sha256Hex(chatId)}`, this.deps.perChat ?? PER_CHAT_LIMIT],
      ['tg:global', this.deps.global ?? GLOBAL_LIMIT],
    ];
    for (const [key, rule] of buckets) {
      for (;;) {
        const r = await consumeToken(db, key, rule, clock);
        if (r.allowed) break;
        const wait = r.retryAfterSeconds * 1000;
        if (budget.waited + wait > this.maxWaitMs) return wait;
        budget.waited += wait;
        await sleep(wait);
      }
    }
    return null;
  }

  async send(message: TelegramOutgoing): Promise<SendResult> {
    const parts = renderParts(message.text, message.language);
    const budget = { waited: 0 };
    let lastId: number | null = null;
    for (const [i, part] of parts.entries()) {
      const last = i === parts.length - 1;
      const markup =
        last && message.buttons?.length
          ? {
              inline_keyboard: message.buttons.map((row) =>
                row.map((b) => ({ text: b.text, callback_data: b.data })),
              ),
            }
          : undefined;
      let plain = false;
      for (;;) {
        const pending = await this.slot(message.chatId, budget);
        if (pending !== null) return { status: 'retryable', code: 'RATE_LIMITED', retryAfterMs: pending };
        const result = await this.deps.api.call<SentMessage>('sendMessage', {
          chat_id: message.chatId,
          text: plain ? htmlToPlain(part) : part,
          ...(plain ? {} : { parse_mode: 'HTML' }),
          link_preview_options: { is_disabled: true },
          ...(markup ? { reply_markup: markup } : {}),
        });
        if (result.ok) {
          lastId = result.result.message_id;
          break;
        }
        if (result.kind === 'rate_limited') {
          if (budget.waited + result.retryAfterMs > this.maxWaitMs) {
            return { status: 'retryable', code: 'RATE_LIMITED', retryAfterMs: result.retryAfterMs };
          }
          budget.waited += result.retryAfterMs;
          await this.deps.sleep(result.retryAfterMs);
          continue;
        }
        if (result.kind === 'retryable') return { status: 'retryable', code: result.code };
        // A formatting Telegram cannot parse is sent once more as plain text instead of failing.
        if (!plain && /parse entities|can't find end/i.test(result.description)) {
          logger.warn({ event: 'telegram.parse_fallback' });
          plain = true;
          continue;
        }
        return { status: 'permanent', code: result.code };
      }
    }
    return { status: 'ok', providerMessageId: lastId === null ? undefined : `tg_${lastId}` };
  }

  async edit(message: TelegramOutgoing & { messageId: string }): Promise<SendResult> {
    const [part = ''] = renderParts(message.text, message.language);
    const markup = {
      inline_keyboard: (message.buttons ?? []).map((row) =>
        row.map((b) => ({ text: b.text, callback_data: b.data })),
      ),
    };
    const budget = { waited: 0 };
    let plain = false;
    for (;;) {
      const pending = await this.slot(message.chatId, budget);
      if (pending !== null) return { status: 'retryable', code: 'RATE_LIMITED', retryAfterMs: pending };
      const result = await this.deps.api.call<unknown>('editMessageText', {
        chat_id: message.chatId,
        message_id: Number(message.messageId),
        text: plain ? htmlToPlain(part) : part,
        ...(plain ? {} : { parse_mode: 'HTML' }),
        link_preview_options: { is_disabled: true },
        reply_markup: markup,
      });
      if (result.ok) return { status: 'ok' };
      if (result.kind === 'rate_limited') {
        if (budget.waited + result.retryAfterMs > this.maxWaitMs) {
          return { status: 'retryable', code: 'RATE_LIMITED', retryAfterMs: result.retryAfterMs };
        }
        budget.waited += result.retryAfterMs;
        await this.deps.sleep(result.retryAfterMs);
        continue;
      }
      if (result.kind === 'retryable') return { status: 'retryable', code: result.code };
      // The same text and buttons again: nothing to change.
      if (/not modified/i.test(result.description)) return { status: 'ok' };
      if (!plain && /parse entities|can't find end/i.test(result.description)) {
        plain = true;
        continue;
      }
      return { status: 'permanent', code: result.code };
    }
  }

  async answerCallback(callbackId: string, text?: string): Promise<void> {
    await this.deps.api.call('answerCallbackQuery', {
      callback_query_id: callbackId,
      ...(text ? { text: text.slice(0, 200) } : {}),
    });
  }

  async clearButtons(chatId: string, messageId: string): Promise<void> {
    await this.deps.api.call('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: Number(messageId),
      reply_markup: { inline_keyboard: [] },
    });
  }
}
