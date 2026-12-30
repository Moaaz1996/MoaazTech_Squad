import { describe, expect, it } from 'vitest';

import { hasSecret, MAX_LEARNED, parseLearned, worthReading } from './learn';
import { memoryBlock } from './service';

/** CR-032 (US-162; RULE-165, RULE-069; EC-331, EC-332): TC-556, what is kept from one message. */
const answer = (...items: (string | { kind: string; text: string })[]) =>
  JSON.stringify({ memories: items.map((i) => (typeof i === 'string' ? { kind: 'fact', text: i } : i)) });

describe('TC-556 what may be remembered', () => {
  it('EC-331 passwords, codes, keys, card and bank numbers are found in both languages', () => {
    for (const text of [
      'My password is Falcon99',
      'كلمة المرور هي ١٢٣٤',
      'رمز التحقق 5521',
      'The API key is on the desk',
      'My card is 4111 1111 1111 1111',
      'بطاقتي ٤١١١١١١١١١١١١١١١',
      'Pay to SA03 8000 0000 6080 1016 7519',
      'Use AIzaSyA1234567890abcdef',
      'It is x9Fk2LmQ8rTz4WvB7nPd1',
    ])
      expect(hasSecret(text), text).toBe(true);
  });

  it('EC-331 ordinary facts are not mistaken for secrets', () => {
    for (const text of [
      'We are 45 people in Riyadh',
      'ميزانيتنا ٢٥٠٠٠٠ ريال',
      'Our office opened on 2024-03-15',
      'Our site is https://example.com/a-long-page-name-2024-about-us',
      'We sell internationalisation services',
    ])
      expect(hasSecret(text), text).toBe(false);
  });

  it('only the words of the person count (RULE-069), no question, each once, at most five', () => {
    const message = 'We are 12 people in Riyadh and we sell coffee machines. Please answer me briefly.';
    expect(
      parseLearned(
        answer(
          'We are 12 people in Riyadh',
          'We are 12 people in Riyadh.',
          { kind: 'preference', text: 'Answer me briefly' },
          'The company won a national award in 2019',
          'Are we 12 people?',
        ),
        message,
      ),
    ).toEqual([
      { kind: 'fact', content: 'We are 12 people in Riyadh' },
      { kind: 'preference', content: 'Answer me briefly' },
    ]);
    const words = ['coffee', 'tea', 'milk', 'sugar', 'water', 'bread', 'salt'];
    const many = words.map((w) => `We sell ${w} every day`);
    expect(parseLearned(answer(...many), many.join('. '))).toHaveLength(MAX_LEARNED);
  });

  it('an answer that is not the asked JSON means nothing', () => {
    for (const text of [
      '',
      'I remember nothing.',
      '{"memories": "x"}',
      '{broken',
      '{"memories":[{"text":5}]}',
    ])
      expect(parseLearned(text, 'We are 12 people in Riyadh')).toEqual([]);
  });

  it('short messages and questions are not read', () => {
    expect(worthReading('Thanks a lot')).toBe(false);
    expect(worthReading('How many days of leave do we give?')).toBe(false);
    expect(worthReading('We are 12 people in Riyadh.')).toBe(true);
    expect(worthReading('نحن شركة صغيرة في الرياض.')).toBe(true);
  });

  it('EC-333 the newest entry comes first, as data with its date', () => {
    const [intro, block] = memoryBlock([
      { content: 'Old', seen_at: new Date('2026-01-01T00:00:00Z') },
      { content: 'New', seen_at: new Date('2026-05-01T00:00:00Z') },
    ]);
    expect(intro).toContain('Knowledge Base');
    expect(block!.indexOf('(2026-05-01) New')).toBeGreaterThan(-1);
    expect(block!.indexOf('New')).toBeLessThan(block!.indexOf('Old'));
    expect(memoryBlock([])).toEqual([]);
  });
});
