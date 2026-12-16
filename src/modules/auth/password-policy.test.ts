import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PASSWORD_REASONS,
  PASSWORD_RULES,
  PASSWORD_SPECIAL_CHARACTERS,
  PwnedPasswordsCheck,
  meetsPasswordRules,
  orderPasswordReasons,
  passwordCharClass,
  passwordRuleReasons,
  passwordRuleStatus,
  samePassword,
} from './password-policy';
import { ownerPasswordProblems } from './owner-setup';
import {
  changePasswordRequestSchema,
  confirmPasswordChangeRequestSchema,
  passwordResetCompleteRequestSchema,
  passwordResetRequestSchema,
  passwordResetVerifyRequestSchema,
} from './schemas';

/**
 * CR-018 RULE-097 / RULE-098: the one shared password rule definition (`src/lib/password-policy.ts`, re-exported
 * here). Test values are built from parts (never key-shaped literals, gitleaks convention).
 */
const pw = (...parts: string[]) => parts.join('');
/** A compliant password of exactly `n` characters (n >= 4): one of each type, then small letters. */
const ofLength = (n: number) => pw('A', '1', '!', 'b'.repeat(n - 3));

describe('TC-364 boundaries and character types (RULE-097, EC-156)', () => {
  it('TC-364 limits are 8 and 20: 7 refused, 8 accepted, 20 accepted, 21 refused', () => {
    expect([PASSWORD_MIN, PASSWORD_MAX]).toEqual([8, 20]);
    expect(passwordRuleReasons(ofLength(7))).toEqual(['too_short']);
    expect(passwordRuleReasons(ofLength(8))).toEqual([]);
    expect(passwordRuleReasons(ofLength(20))).toEqual([]);
    expect(passwordRuleReasons(ofLength(21))).toEqual(['too_long']);
    expect(meetsPasswordRules(ofLength(8))).toBe(true);
    expect(meetsPasswordRules(ofLength(21))).toBe(false);
  });

  it('TC-364 each character type missing alone is named; all four missing names every one', () => {
    expect(passwordRuleReasons(pw('abcdef', '1', '!'))).toEqual(['no_uppercase']);
    expect(passwordRuleReasons(pw('ABCDEF', '1', '!'))).toEqual(['no_lowercase']);
    expect(passwordRuleReasons(pw('Abcdef', 'g', '!'))).toEqual(['no_digit']);
    expect(passwordRuleReasons(pw('Abcdef', '1', 'g'))).toEqual(['no_special']);
    // Every failed rule at once, in the documented order (RULE-098).
    expect(passwordRuleReasons(pw('\u0628', '\u0628'))).toEqual([
      'too_short',
      'no_uppercase',
      'no_lowercase',
      'no_digit',
      'no_special',
      'disallowed_character',
    ]);
    expect(passwordRuleReasons('')).toEqual(['required']);
  });

  it('TC-364 exactly one of each type is enough', () => {
    expect(passwordRuleReasons(pw('A', 'b', '1', '!', 'cdef'))).toEqual([]);
    expect(passwordRuleReasons(pw('aaaa', 'B', 'aa', '9', '~'))).toEqual([]);
  });
});

describe('TC-365 disallowed characters (RULE-097, EC-153, EC-154, EC-155)', () => {
  const base = pw('Abcd', '1', '!x');
  const cases: [string, string][] = [
    ['leading space', pw(' ', base)],
    ['trailing space', pw(base, ' ')],
    ['middle space', pw('Abc', ' ', 'd1!x')],
    ['tab', pw(base, '\t')],
    ['line break', pw(base, '\n')],
    ['Arabic letter', pw(base, '\u0628')],
    ['Arabic-Indic digit', pw('Abcd', '\u0663', '!xy')],
    ['Persian digit', pw('Abcd', '\u06F3', '!xy')],
    ['accented letter', pw(base, '\u00E9')],
    ['full-width capital', pw('\uFF21', 'bcd1!xy')],
    ['emoji', pw(base, '\u{1F600}')],
    ['no-break space', pw(base, '\u00A0')],
    ['zero-width space', pw(base, '\u200B')],
    ['euro sign', pw(base, '\u20AC')],
    ['Arabic comma', pw(base, '\u060C')],
    ['Arabic question mark', pw(base, '\u061F')],
  ];
  for (const [name, value] of cases) {
    it(`TC-365 ${name} is a disallowed character (nothing is trimmed)`, () => {
      expect(passwordRuleReasons(value)).toContain('disallowed_character');
      expect(meetsPasswordRules(value)).toBe(false);
    });
  }

  it('TC-365 Arabic-Indic and full-width digits and letters never count as digits or letters', () => {
    expect(passwordCharClass('\u0663')).toBe('other');
    expect(passwordCharClass('\uFF21')).toBe('other');
    expect(passwordRuleReasons(pw('Abcdef', '\u0663', '!'))).toEqual(['no_digit', 'disallowed_character']);
  });

  it('TC-365 the class of every printable ASCII character is exact (A-Z, a-z, 0-9, 32 symbols); the space is not allowed', () => {
    const classes = { upper: 0, lower: 0, digit: 0, special: 0, other: 0 };
    for (let c = 0x20; c <= 0x7e; c += 1) classes[passwordCharClass(String.fromCharCode(c))] += 1;
    expect(classes).toEqual({ upper: 26, lower: 26, digit: 10, special: 32, other: 1 });
  });
});

describe('TC-366 the 32 special characters (RULE-097, Q-1)', () => {
  it('TC-366 the list is the 32 printable ASCII symbols', () => {
    expect([...PASSWORD_SPECIAL_CHARACTERS]).toHaveLength(32);
    expect(new Set(PASSWORD_SPECIAL_CHARACTERS).size).toBe(32);
  });
  for (const ch of PASSWORD_SPECIAL_CHARACTERS) {
    it(`TC-366 "${ch}" alone satisfies the special-character rule`, () => {
      expect(passwordRuleReasons(pw('Abcdef', '1', ch))).toEqual([]);
    });
  }
  it('TC-366 a password without any of them fails the special-character rule', () => {
    expect(passwordRuleReasons(pw('Abcdefg', '1'))).toEqual(['no_special']);
  });
});

describe('TC-373 confirm value and same-as-current (RULE-097, RULE-098, EC-161, EC-162)', () => {
  it('TC-373 an empty or different confirm value is confirm_mismatch; an equal one passes', () => {
    const good = ofLength(10);
    expect(passwordRuleReasons(good, good)).toEqual([]);
    expect(passwordRuleReasons(good, '')).toEqual(['confirm_mismatch']);
    expect(passwordRuleReasons(good, pw(good, 'x'))).toEqual(['confirm_mismatch']);
    expect(passwordRuleReasons('', '')).toEqual(['required']);
  });

  it('TC-373 EC-161 a case-only difference is a different password; the exact one is the same', () => {
    expect(samePassword(pw('Abcdef', '1!'), pw('abcdef', '1!'))).toBe(false);
    expect(samePassword(pw('Abcdef', '1!'), pw('Abcdef', '1!'))).toBe(true);
  });

  it('TC-368 reasons are ordered as Problem.reasons; the rules list has the six lines L1..L6', () => {
    expect(PASSWORD_REASONS).toEqual([
      'required',
      'too_short',
      'too_long',
      'no_uppercase',
      'no_lowercase',
      'no_digit',
      'no_special',
      'disallowed_character',
      'confirm_mismatch',
      'same_as_current',
      'found_in_breach',
    ]);
    expect(orderPasswordReasons(['found_in_breach', 'too_short', 'same_as_current'])).toEqual([
      'too_short',
      'same_as_current',
      'found_in_breach',
    ]);
    expect(PASSWORD_RULES.map((r) => r.id)).toEqual([
      'length',
      'uppercase',
      'lowercase',
      'digit',
      'special',
      'allowed',
    ]);
  });

  it('TC-367 the live status of each line (empty: nothing met; each type turns its line met)', () => {
    expect(Object.values(passwordRuleStatus(''))).toEqual([false, false, false, false, false, false]);
    expect(passwordRuleStatus('a')).toEqual({
      length: false,
      uppercase: false,
      lowercase: true,
      digit: false,
      special: false,
      allowed: true,
    });
    expect(Object.values(passwordRuleStatus(ofLength(12)))).toEqual([true, true, true, true, true, true]);
    expect(passwordRuleStatus(pw(ofLength(10), ' ')).allowed).toBe(false);
  });
});

describe('TC-369 owner:create uses the same rules (RULE-098, EC-163)', () => {
  it('TC-369 EC-163 non-compliant passwords are refused with the same reasons; the repeat must match', () => {
    expect(ownerPasswordProblems(pw('sh', '1A!'), pw('sh', '1A!'))).toEqual(['too_short']);
    expect(ownerPasswordProblems(pw('with space ', 'A1!'), pw('with space ', 'A1!'))).toEqual([
      'disallowed_character',
    ]);
    const good = ofLength(12);
    expect(ownerPasswordProblems(good, pw(good, 'x'))).toEqual(['confirm_mismatch']);
    expect(ownerPasswordProblems(good, good)).toEqual([]);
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

describe('B3 request bodies (API-122, API-124, API-125, API-126, API-128)', () => {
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
    // The policy is the service's, so a short or empty password gets PASSWORD_TOO_WEAK with reasons, not a 400.
    expect(
      changePasswordRequestSchema.safeParse({ currentPassword: 'a', newPassword: '', confirmPassword: '' })
        .success,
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

  it('TC-369 CR-018 API-122 and API-128 require confirmPassword (RULE-098); nothing is trimmed', () => {
    expect(changePasswordRequestSchema.safeParse({ currentPassword: 'a', newPassword: 'b' }).success).toBe(
      false,
    );
    expect(passwordResetCompleteRequestSchema.safeParse({ resetToken: 't', newPassword: 'b' }).success).toBe(
      false,
    );
    expect(
      passwordResetCompleteRequestSchema.parse({
        resetToken: 't',
        newPassword: ' b ',
        confirmPassword: ' b ',
      }),
    ).toEqual({ resetToken: 't', newPassword: ' b ', confirmPassword: ' b ' });
  });
});

describe('CR-018 B3b security review: SEC-039 owner:create also refuses a known leaked password (RULE-097)', () => {
  it('SEC-039 a compliant but leaked password is refused with found_in_breach before the identity is created; an unreachable list is accepted (Q-17)', async () => {
    const { createOwner } = await import('./owner-setup');
    const db = {
      query: async () => [{ n: 0 }],
      transaction: async () => ({ accountId: 'a', userId: 'u' }),
    } as unknown as Parameters<typeof createOwner>[0];
    let created = 0;
    const admin = {
      createUser: async () => {
        created += 1;
        return { userId: 'u' };
      },
    };
    const input = {
      email: 'owner@example.test',
      password: pw('Leaked', '1', '!', 'Pass'),
      accountName: 'X',
      uiLanguage: 'en' as const,
    };
    await expect(
      createOwner(db, admin, input, { leakedPasswords: { check: async () => 'leaked' as const } }),
    ).rejects.toMatchObject({ code: 'PASSWORD_TOO_WEAK', extensions: { reasons: ['found_in_breach'] } });
    expect(created).toBe(0);
    await expect(
      createOwner(db, admin, input, { leakedPasswords: { check: async () => 'unavailable' as const } }),
    ).resolves.toEqual({ accountId: 'a', userId: 'u' });
    expect(created).toBe(1);
  });
});
