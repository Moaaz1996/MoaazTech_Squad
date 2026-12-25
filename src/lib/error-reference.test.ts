import { describe, expect, it } from 'vitest';

import { digestReference, errorReference, parseReference, withReference } from './error-reference';

describe('RULE-125 the reference of an error', () => {
  it('TC-440 comes from the first 40 bits of the id, in letters and digits that cannot be mixed up', () => {
    expect(errorReference('00000000-0000-4000-8000-000000000000')).toBe('0000-0000');
    expect(errorReference('ffffffff-ffff-4fff-8fff-ffffffffffff')).toBe('ZZZZ-ZZZZ');
    expect(errorReference(crypto.randomUUID())).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });

  it('TC-440 a page uses the digest that the browser and the server both have', () => {
    expect(digestReference('33')).toBe('0000-0011');
    expect(digestReference('4294967295')).toBe(digestReference('4294967295@E394'));
    for (const none of [undefined, '', 'NEXT_REDIRECT;replace;/en;307;', 'NEXT_HTTP_ERROR_FALLBACK;404'])
      expect(digestReference(none)).toBeNull();
  });

  it('TC-440 is found as a person types it', () => {
    expect(parseReference(' 7f3k 92qd ')).toBe('7F3K-92QD');
    expect(parseReference('oil0-0000')).toBe('0110-0000');
    for (const wrong of ['', '7F3K-92Q', '7F3K-92QDX', '7F3K-92Q!', 'UUUU-UUUU'])
      expect(parseReference(wrong)).toBeNull();
  });

  it('TC-440 keeps its own direction inside the sentence', () => {
    expect(withReference('Something went wrong.', '7F3K-92QD', 'en')).toBe(
      'Something went wrong. (reference \u20667F3K-92QD\u2069)',
    );
  });
});
