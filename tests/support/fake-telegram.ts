import type { TelegramButton, TelegramOutgoing, TelegramTransport } from '@/modules/channels';
import type { SendResult } from '@/modules/notifications';

/**
 * Telegram test doubles (no network, no real bot):
 * - {@link FakeBotApi}: the Bot API's HTTP answers (`/bot<token>/<method>`) for the real transport; scripted
 *   failures (429 with retry_after, 5xx, 403, network error, entity parse error). Used by transport tests and,
 *   through fake-upstream, by the e2e stack.
 * - {@link FakeTelegramTransport}: the module port, recording messages, for service-level integration tests.
 */
export interface BotCall {
  method: string;
  params: Record<string, unknown>;
}

export type BotScript =
  | { kind: '429'; retryAfter: number }
  | { kind: '500' }
  | { kind: '403' }
  | { kind: 'network' }
  | { kind: 'parse' };

export class FakeBotApi {
  readonly calls: BotCall[] = [];
  private script: BotScript[] = [];
  private nextId = 100;

  fail(...results: BotScript[]): void {
    this.script.push(...results);
  }

  reset(): void {
    this.calls.length = 0;
    this.script = [];
  }

  /** Messages delivered (sendMessage calls answered ok). */
  get messages(): { chatId: string; text: string; markup: unknown }[] {
    return this.calls
      .filter((c) => c.method === 'sendMessage' && c.params.__ok === true)
      .map((c) => ({
        chatId: String(c.params.chat_id),
        text: String(c.params.text),
        markup: c.params.reply_markup,
      }));
  }

  handle(url: string, body: string | null): Response {
    const m = /\/bot[^/]+\/(\w+)$/u.exec(new URL(url).pathname);
    const method = m?.[1] ?? 'unknown';
    const params = JSON.parse(body ?? '{}') as Record<string, unknown>;
    const call: BotCall = { method, params };
    this.calls.push(call);
    const scripted = method === 'sendMessage' ? this.script.shift() : undefined;
    const json = (status: number, payload: unknown) =>
      new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
    if (scripted?.kind === 'network') throw new TypeError('fetch failed');
    if (scripted?.kind === '429') {
      return json(429, {
        ok: false,
        error_code: 429,
        description: `Too Many Requests: retry after ${scripted.retryAfter}`,
        parameters: { retry_after: scripted.retryAfter },
      });
    }
    if (scripted?.kind === '500')
      return json(502, { ok: false, error_code: 502, description: 'Bad Gateway' });
    if (scripted?.kind === '403') {
      return json(403, { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' });
    }
    if (scripted?.kind === 'parse' && params.parse_mode === 'HTML') {
      return json(400, { ok: false, error_code: 400, description: "Bad Request: can't parse entities" });
    }
    if (method === 'sendMessage') {
      const text = String(params.text ?? '');
      if (Array.from(text).length > 4096) {
        return json(400, { ok: false, error_code: 400, description: 'Bad Request: message is too long' });
      }
      params.__ok = true;
      return json(200, { ok: true, result: { message_id: ++this.nextId, chat: { id: params.chat_id } } });
    }
    return json(200, { ok: true, result: true });
  }

  fetch(): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      return this.handle(url, (init?.body as string | undefined) ?? null);
    }) as typeof fetch;
  }
}

export interface SentTelegram {
  chatId: string;
  text: string;
  language: 'ar' | 'en';
  buttons: TelegramButton[][];
}

export class FakeTelegramTransport implements TelegramTransport {
  readonly sent: SentTelegram[] = [];
  readonly answered: { id: string; text?: string }[] = [];
  readonly cleared: { chatId: string; messageId: number }[] = [];
  /** Messages edited (CR-009 knowledge card), in order. */
  readonly edited: (SentTelegram & { messageId: number })[] = [];
  private script: SendResult[] = [];
  private editScript: SendResult[] = [];

  fail(times: number, result: SendResult = { status: 'retryable', code: 'DELIVERY_FAILED' }): void {
    for (let i = 0; i < times; i++) this.script.push(result);
  }

  /** The next `times` edits fail with `result` (nothing is recorded in `edited`). */
  failEdits(times: number, result: SendResult = { status: 'retryable', code: 'DELIVERY_FAILED' }): void {
    for (let i = 0; i < times; i++) this.editScript.push(result);
  }

  reset(): void {
    this.sent.length = 0;
    this.answered.length = 0;
    this.cleared.length = 0;
    this.edited.length = 0;
    this.script = [];
    this.editScript = [];
  }

  last(): SentTelegram | undefined {
    return this.sent.at(-1);
  }

  async send(message: TelegramOutgoing): Promise<SendResult> {
    const scripted = this.script.shift();
    if (scripted) return scripted;
    this.sent.push({
      chatId: message.chatId,
      text: message.text,
      language: message.language,
      buttons: message.buttons ?? [],
    });
    return { status: 'ok', providerMessageId: `tg_${this.sent.length}` };
  }

  async answerCallback(id: string, text?: string): Promise<void> {
    this.answered.push({ id, text });
  }

  async clearButtons(chatId: string, messageId: number): Promise<void> {
    this.cleared.push({ chatId, messageId });
  }

  async edit(message: TelegramOutgoing & { messageId: number }): Promise<SendResult> {
    const scripted = this.editScript.shift();
    if (scripted) return scripted;
    this.edited.push({
      chatId: message.chatId,
      text: message.text,
      language: message.language,
      buttons: message.buttons ?? [],
      messageId: message.messageId,
    });
    return { status: 'ok' };
  }
}
