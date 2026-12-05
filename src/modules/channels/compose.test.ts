import { describe, expect, it } from 'vitest';

import { DISCLAIMERS } from '@/modules/agents';

import {
  CHANNEL_TEXT_LIMIT,
  callbackData,
  channelText,
  clipText,
  knowledgeCard,
  parseCallback,
  parseLineChoice,
  sourcesBlock,
  splitDisclaimer,
  text,
} from './compose';

const LINK = 'https://msq.test/en/chat/t1';

describe('RULE-045 channel texts', () => {
  it('a short answer is sent whole with its sources (RULE-014) and disclaimer (RULE-058)', () => {
    const out = channelText({
      lang: 'en',
      header: '**Legal**',
      body: 'Short answer.',
      disclaimer: DISCLAIMERS.legal.en,
      sources: [
        { kind: 'web', title: 'SAMA', url: 'https://sama.gov.sa/x', accessedAt: '2026-11-20T10:00:00Z' },
      ],
      link: LINK,
      summary: null,
    });
    expect(out).toContain('Short answer.');
    expect(out).toContain(DISCLAIMERS.legal.en);
    expect(out).toContain('[SAMA](https://sama.gov.sa/x) (accessed 2026-11-20)');
    expect(out).not.toContain('Full answer');
  });

  it('TC-146 a 6,000-character answer becomes a summary of at most 1,000 characters + disclaimer + links', () => {
    const body = 'This clause is enforceable under the Civil Transactions Law. '.repeat(100);
    expect(body.length).toBeGreaterThan(6000);
    const out = channelText({
      lang: 'en',
      header: '**Legal**',
      body,
      disclaimer: DISCLAIMERS.legal.en,
      sources: [{ kind: 'kb', title: 'Contract policy', url: null, accessedAt: null }],
      link: LINK,
      summary: 'S'.repeat(1500),
    });
    const summary = out.split('\n\n')[1]!.split('\n')[1]!;
    expect(Array.from(summary).length).toBeLessThanOrEqual(1000);
    expect(out).toContain(DISCLAIMERS.legal.en);
    expect(out).toContain(`Sources (1) are listed with the full answer: ${LINK}`);
    expect(out).toContain(`Full answer: ${LINK}`);
    expect(out.length).toBeLessThan(CHANNEL_TEXT_LIMIT);
  });

  it('without a summary the answer itself is cut at a sentence', () => {
    const out = channelText({
      lang: 'ar',
      header: '',
      body: 'جملة أولى. '.repeat(600),
      disclaimer: null,
      sources: [],
      link: LINK,
      summary: null,
    });
    expect(out).toContain('ملخص إجابة طويلة:');
    expect(out).toContain('الإجابة الكاملة');
  });

  it('a long text without a link is clipped to the limit', () => {
    const out = channelText({
      lang: 'en',
      header: '',
      body: 'x'.repeat(5000),
      disclaimer: null,
      sources: [],
      link: null,
      summary: null,
    });
    expect(Array.from(out).length).toBeLessThanOrEqual(CHANNEL_TEXT_LIMIT);
  });

  it('splits the disclaimer in either language and clips at sentence boundaries', () => {
    expect(splitDisclaimer(`Answer.\n\n${DISCLAIMERS.hr.ar}`, null)).toEqual({
      body: 'Answer.',
      disclaimer: DISCLAIMERS.hr.ar,
    });
    expect(splitDisclaimer('Plain.', 'finance')).toEqual({ body: 'Plain.', disclaimer: null });
    expect(clipText('One. Two. Three.', 12)).toBe('One. Two.…');
    expect(clipText('short', 10)).toBe('short');
  });

  it('lists at most 5 sources and fills texts in both languages', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      kind: 'web' as const,
      title: `S${i}`,
      url: null,
      accessedAt: null,
    }));
    expect(sourcesBlock('en', many).split('\n')).toHaveLength(6);
    expect(sourcesBlock('en', [])).toBe('');
    expect(text('ar', 'taskSaved', { title: 'x' })).toContain('x');
    expect(text('en', 'taskSaved')).toContain('{title}');
  });

  it('button data fits Telegram’s 64 bytes and round-trips', () => {
    const id = '0b6a1f8e-3c1d-4a5b-9e7f-1234567890ab';
    const data = callbackData('rm', id, 'tmr');
    expect(Buffer.byteLength(data)).toBeLessThanOrEqual(64);
    expect(parseCallback(data)).toEqual({ kind: 'rm', id, choice: 'tmr' });
    expect(parseCallback('xx:1:2')).toBeNull();
    expect(parseCallback(null)).toBeNull();
  });
});

describe('US-062 RULE-078 D-8 knowledge card on Telegram', () => {
  const CARD = '0b5f3c1e-8d2a-4c3e-9f1a-2b3c4d5e6f70';
  const line = (over: Partial<Parameters<typeof knowledgeCard>[0]['lines'][number]> = {}) => ({
    flag: 'conflict' as const,
    existingText: 'VAT in KSA is 15%',
    newText: 'VAT is now 5% for us',
    status: 'pending' as const,
    choice: null,
    ...over,
  });

  it('TC-236 one message, one row of three buttons per open line; button data ≤ 64 bytes', () => {
    const card = knowledgeCard({
      lang: 'en',
      cardId: CARD,
      lines: [line(), line({ flag: 'duplicate', existingText: 'SLA is 4 hours', newText: 'SLA is 4 hours' })],
      more: 0,
      link: 'https://msq.test/en/knowledge/suggestions',
    });
    expect(card.text).toContain('1. This contradicts what I know: VAT in KSA is 15%. Which is correct?');
    expect(card.text).toContain('You said: VAT is now 5% for us');
    expect(card.text).toContain('2. I already know this: SLA is 4 hours.');
    expect(card.buttons).toHaveLength(2);
    expect(card.buttons[0]!.map((b) => b.text)).toEqual(['1 · Keep old', '1 · Use new', '1 · Keep both']);
    expect(card.buttons[1]!.map((b) => b.data)).toEqual([`kq:${CARD}:1o`, `kq:${CARD}:1n`, `kq:${CARD}:1b`]);
    for (const b of card.buttons.flat()) expect(Buffer.byteLength(b.data)).toBeLessThanOrEqual(64);
    expect(parseCallback(card.buttons[0]![1]!.data)).toEqual({ kind: 'kq', id: CARD, choice: '0n' });
  });

  it('TC-237 TC-235 a decided line shows the choice and loses its buttons; an expired one says so (Arabic)', () => {
    const card = knowledgeCard({
      lang: 'ar',
      cardId: CARD,
      lines: [line({ status: 'accepted', choice: 'use_new' }), line({ status: 'expired' }), line()],
      more: 2,
      link: 'https://msq.test/ar/knowledge/suggestions',
    });
    expect(card.text).toContain('اخترت: استخدم الجديد');
    expect(card.text).toContain('انتهت مدته');
    expect(card.text).toContain('2 أخرى تنتظر في تبويب المقترحات');
    expect(card.buttons).toHaveLength(1);
    expect(card.buttons[0]!.map((b) => b.text)).toEqual([
      '3 · أبقِ القديم',
      '3 · استخدم الجديد',
      '3 · احتفظ بالاثنين',
    ]);
  });

  it('button choices: line 0..4 and o / n / b only', () => {
    expect(parseLineChoice('4b')).toEqual({ line: 4, choice: 'keep_both' });
    expect(parseLineChoice('0o')).toEqual({ line: 0, choice: 'keep_old' });
    expect(parseLineChoice('5n')).toBeNull();
    expect(parseLineChoice('1x')).toBeNull();
  });
});
