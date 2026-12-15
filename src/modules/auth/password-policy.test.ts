import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  PASSWORD_MAX,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN,
  PwnedPasswordsCheck,
  isShortPassword,
  lengthReasons,
  passwordLength,
  samePassword,
} from './password-policy';
import {
  changePasswordRequestSchema,
  confirmPasswordChangeRequestSchema,
  passwordResetRequestSchema,
  passwordResetVerifyRequestSchema,
} from './schemas';

/** CR-017 password policy (RULE-092, RULE-095, RULE-096; owner decision 2026-12-15: 8..64; Q-17). */
describe('TC-343 password length and sameness (RULE-092, RULE-096)', () => {
  it('US-099 TC-343 limits are 8 and 64; length counts Unicode characters after NFC (an Arabic letter counts once)', () => {
    expect([PASSWORD_MIN, PASSWORD_MAX]).toEqual([8, 64]);
    expect(lengthReasons('a'.repeat(7))).toEqual(['too_short']);
    expect(lengthReasons('a'.repeat(8))).toEqual([]);
    expect(lengthReasons('a'.repeat(64))).toEqual([]);
    expect(lengthReasons('a'.repeat(65))).toEqual(['too_long']);
    expect(passwordLength('ثمانيةحر')).toBe(8);
    // "é" typed as e + combining accent is one character after NFC; an emoji outside the BMP is one character.
    expect(passwordLength('é'.repeat(8))).toBe(8);
    expect(passwordLength('\u{1F600}'.repeat(8))).toBe(8);
    expect(isShortPassword('abc1234')).toBe(true);
    expect(isShortPassword('abc12345')).toBe(false);
    expect(isShortPassword('ثمانيةحر')).toBe(false);
  });

  it('SEC-032 a password over the provider limit of 72 bytes is too_long here, before any code (Arabic letters are 2 bytes, emoji 4)', () => {
    expect(PASSWORD_MAX_BYTES).toBe(72);
    const arabic = 'ب'; // 2 bytes in UTF-8
    expect(lengthReasons(arabic.repeat(36))).toEqual([]); // 36 characters, 72 bytes
    expect(lengthReasons(arabic.repeat(37))).toEqual(['too_long']); // 37 characters, 74 bytes
    expect(lengthReasons('\u{1F600}'.repeat(18))).toEqual([]); // 18 characters, 72 bytes
    expect(lengthReasons('\u{1F600}'.repeat(19))).toEqual(['too_long']);
    expect(lengthReasons('a'.repeat(64))).toEqual([]); // ASCII: the 64-character limit decides
  });

  it('US-099 TC-343 the same password in two Unicode spellings counts as the same', () => {
    expect(samePassword('café au lait', 'café au lait')).toBe(true);
    expect(samePassword('one passphrase', 'One passphrase')).toBe(false);
  });
});

describe('TC-343 Pwned Passwords range check (RULE-092, Q-17)', () => {
  const sha1 = (p: string) => createHash('sha1').update(p, 'utf8').digest('hex').toUpperCase();

  function fakeRange(leaked: string[], seen: string[], status = 200): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(String(input));
      expect(new Headers(init?.headers).get('Add-Padding')).toBe('true');
      if (status !== 200) return new Response('', { status });
      const prefix = String(input).slice(-5);
      const lines = leaked
        .map(sha1)
        .filter((h) => h.startsWith(prefix))
        .map((h) => `${h.slice(5)}:7`);
      lines.push(`${sha1('padding').slice(5)}:0`);
      return new Response(lines.join('\r\n'));
    }) as typeof fetch;
  }

  it('US-099 TC-343 only the first 5 characters of the SHA-1 leave the server; a listed suffix is leaked', async () => {
    const seen: string[] = [];
    const check = new PwnedPasswordsCheck({
      fetch: fakeRange(['password123'], seen),
      baseUrl: 'https://pwned.test/',
    });
    expect(await check.check('password123')).toBe('leaked');
    expect(await check.check('a long and unlisted passphrase')).toBe('not_found');
    expect(seen[0]).toBe(`https://pwned.test/range/${sha1('password123').slice(0, 5)}`);
    for (const url of seen) {
      expect(url).not.toContain('password123');
      expect(url).toMatch(/\/range\/[0-9A-F]{5}$/);
    }
  });

  it('US-099 TC-343 padding lines (count 0) never match; errors and time-outs are "unavailable"', async () => {
    const padded = (async () =>
      new Response(`${sha1('padded secret').slice(5)}:0`)) as unknown as typeof fetch;
    expect(await new PwnedPasswordsCheck({ fetch: padded }).check('padded secret')).toBe('not_found');
    expect(await new PwnedPasswordsCheck({ fetch: fakeRange([], [], 503) }).check('x')).toBe('unavailable');
    const failing = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await new PwnedPasswordsCheck({ fetch: failing }).check('x')).toBe('unavailable');
  });
});

describe('B3 request bodies (API-122, API-124, API-125, API-126)', () => {
  it('US-100 TC-354 the reset address is trimmed before it is checked; unknown fields are refused', () => {
    expect(passwordResetRequestSchema.parse({ email: '  owner@example.test ' })).toEqual({
      email: 'owner@example.test',
    });
    expect(passwordResetRequestSchema.safeParse({ email: 'not an address' }).success).toBe(false);
    expect(passwordResetVerifyRequestSchema.safeParse({ email: 'o@e.test', code: '١٢٣٤٥٦' }).success).toBe(
      false,
    );
    expect(
      changePasswordRequestSchema.safeParse({ currentPassword: 'a', newPassword: 'b', confirm: 'b' }).success,
    ).toBe(false);
    // The policy (8..64) is the service's, so a short password gets PASSWORD_TOO_WEAK with reasons, not a 400.
    expect(
      changePasswordRequestSchema.safeParse({ currentPassword: 'a', newPassword: 'short' }).success,
    ).toBe(true);
    expect(
      confirmPasswordChangeRequestSchema.safeParse({
        changeToken: 't',
        method: 'email',
        code: '12345',
        newPassword: 'x',
      }).success,
    ).toBe(false);
  });
});
