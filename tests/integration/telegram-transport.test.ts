import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { TelegramBotApi } from '@/channels/telegram/bot-api';
import { TelegramBotTransport } from '@/channels/telegram/transport';
import type { Db } from '@/lib/db/types';

import { FakeBotApi } from '../support/fake-telegram';
import { MutableClock } from '../support/mutable-clock';
import { createMigratedDb } from './support/db';
import { pgliteDb } from './support/pglite-db';

/**
 * ADR-012 transport against a fake Bot API (no network) with a controllable clock: rate limits (1 message/s per
 * chat, 25/s overall) shared through Postgres, 429 retry_after, RULE-044 outcomes and the 4,096-character split.
 */
describe('Telegram transport (ADR-012, RULE-044, RULE-045)', () => {
  let pg: PGlite;
  let db: Db;
  let clock: MutableClock;
  let bot: FakeBotApi;
  let sleeps: number[];
  let transport: TelegramBotTransport;

  beforeAll(async () => {
    pg = await createMigratedDb();
    db = pgliteDb(pg);
  });
  afterAll(async () => pg.close());

  beforeEach(async () => {
    await db.query(`delete from ops.rate_limit_bucket`);
    clock = new MutableClock('2026-11-27T09:00:00Z');
    bot = new FakeBotApi();
    sleeps = [];
    transport = new TelegramBotTransport({
      api: new TelegramBotApi({ token: 'test-token', fetch: bot.fetch() }),
      db,
      clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock.advance(ms);
      },
    });
  });

  it('sends HTML with buttons on the last part and no link previews', async () => {
    const result = await transport.send({
      chatId: '42',
      text: '**Hi** <you>',
      language: 'en',
      buttons: [[{ text: 'Done', data: 'rm:x:done' }]],
    });
    expect(result).toEqual({ status: 'ok', providerMessageId: 'tg_101' });
    const call = bot.calls[0]!;
    expect(call.method).toBe('sendMessage');
    expect(call.params).toMatchObject({
      chat_id: '42',
      text: '<b>Hi</b> &lt;you&gt;',
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: 'Done', callback_data: 'rm:x:done' }]] },
    });
  });

  it('at most 1 message per second per chat: the second waits for its slot (controllable clock)', async () => {
    await transport.send({ chatId: '42', text: 'one', language: 'en' });
    await transport.send({ chatId: '42', text: 'two', language: 'en' });
    await transport.send({ chatId: '7', text: 'other chat', language: 'en' });
    expect(bot.messages.map((m) => m.text)).toEqual(['one', 'two', 'other chat']);
    expect(sleeps).toEqual([1000]); // only the same chat waited
  });

  it('at most 25 messages per second overall', async () => {
    for (let i = 0; i < 26; i++)
      await transport.send({ chatId: String(1000 + i), text: `m${i}`, language: 'en' });
    expect(bot.messages).toHaveLength(26);
    expect(sleeps).toEqual([1000]);
  });

  it('honours 429 retry_after inside the send when it is short', async () => {
    bot.fail({ kind: '429', retryAfter: 3 });
    const result = await transport.send({ chatId: '42', text: 'hello', language: 'en' });
    expect(result.status).toBe('ok');
    expect(sleeps).toContain(3000);
    expect(bot.messages).toHaveLength(1);
  });

  it('a long retry_after is returned to the job (RULE-044 retry later)', async () => {
    bot.fail({ kind: '429', retryAfter: 60 });
    expect(await transport.send({ chatId: '42', text: 'hello', language: 'en' })).toEqual({
      status: 'retryable',
      code: 'RATE_LIMITED',
      retryAfterMs: 60_000,
    });
  });

  it('5xx and network errors are retryable; a blocked bot is permanent', async () => {
    bot.fail({ kind: '500' });
    expect((await transport.send({ chatId: '42', text: 'a', language: 'en' })).status).toBe('retryable');
    bot.fail({ kind: 'network' });
    expect((await transport.send({ chatId: '43', text: 'a', language: 'en' })).status).toBe('retryable');
    bot.fail({ kind: '403' });
    expect(await transport.send({ chatId: '44', text: 'a', language: 'en' })).toEqual({
      status: 'permanent',
      code: 'CHANNEL_BLOCKED',
    });
  });

  it('formatting Telegram cannot parse is sent again as plain text', async () => {
    bot.fail({ kind: 'parse' });
    const result = await transport.send({
      chatId: '42',
      text: '**Bold** [link](https://x.test/a)',
      language: 'en',
    });
    expect(result.status).toBe('ok');
    expect(bot.messages[0]!.text).toBe('Bold link (https://x.test/a)');
  });

  it('a 9,000-character text arrives in parts of at most 4,096 characters, one per second', async () => {
    const text = Array.from({ length: 32 }, (_, i) => `Paragraph ${i}: ${'detail '.repeat(40)}`).join('\n\n');
    expect(text.length).toBeGreaterThan(9000);
    const result = await transport.send({
      chatId: '42',
      text,
      language: 'en',
      buttons: [[{ text: 'Ok', data: 'x' }]],
    });
    expect(result.status).toBe('ok');
    expect(bot.messages.length).toBeGreaterThanOrEqual(3);
    for (const m of bot.messages) expect(m.text.length).toBeLessThanOrEqual(4096);
    expect(bot.messages.at(-1)!.markup).toBeDefined();
    expect(bot.messages[0]!.markup).toBeUndefined();
    expect(sleeps.length).toBe(bot.messages.length - 1);
  });

  it('answers callbacks and clears buttons', async () => {
    await transport.answerCallback('cb1', 'Done');
    await transport.clearButtons('42', '7');
    expect(bot.calls.map((c) => c.method)).toEqual(['answerCallbackQuery', 'editMessageReplyMarkup']);
    expect(bot.calls[1]!.params).toMatchObject({
      chat_id: '42',
      message_id: 7,
      reply_markup: { inline_keyboard: [] },
    });
  });
});
