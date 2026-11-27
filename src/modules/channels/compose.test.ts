import { describe, expect, it } from 'vitest';

import { DISCLAIMERS } from '@/modules/agents';

import {
  CHANNEL_TEXT_LIMIT,
  callbackData,
  channelText,
  clipText,
  parseCallback,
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
