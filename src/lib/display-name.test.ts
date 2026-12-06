import { describe, expect, it } from 'vitest';

import { displayNameProblem, normaliseDisplayName } from './display-name';

const cp = (...codes: number[]) => String.fromCodePoint(...codes);

describe('CR-012 display name rules (RULE-081, EC-086)', () => {
  it('US-065 RULE-081 trims every Unicode space, normalises to NFC and turns empty into null', () => {
    expect(normaliseDisplayName('  Moaaz  ')).toBe('Moaaz');
    expect(normaliseDisplayName(`${cp(0x3000)}Moaaz${cp(0xa0)}${cp(0x200b)}`)).toBe('Moaaz');
    expect(normaliseDisplayName(`Re${cp(0x301)}mi`)).toBe(`R${cp(0xe9)}mi`);
    expect(normaliseDisplayName('   ')).toBeNull();
    expect(normaliseDisplayName('')).toBeNull();
    expect(normaliseDisplayName(null)).toBeNull();
    expect(normaliseDisplayName('محمد  Moaaz')).toBe('محمد  Moaaz'); // inner spaces stay
  });

  it('US-065 TC-251 counts characters as code points: 60 emoji pass, 61 letters do not', () => {
    expect(displayNameProblem(cp(0x1f642).repeat(60))).toBeNull();
    expect(displayNameProblem('a'.repeat(60))).toBeNull();
    expect(displayNameProblem('a'.repeat(61))).toBe('tooLong');
  });

  it('US-065 TC-251 refuses control characters, line breaks and every direction override or isolate', () => {
    for (const code of [0x00, 0x07, 0x09, 0x0a, 0x0d, 0x7f, 0x85, 0x2028, 0x2029]) {
      expect(displayNameProblem(`Mo${cp(code)}az`), code.toString(16)).toBe('invalidCharacters');
    }
    for (const code of [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) {
      expect(displayNameProblem(`Mo${cp(code)}az`), code.toString(16)).toBe('invalidCharacters');
    }
    // Marks that only shape text (right-to-left mark, zero-width joiner in an emoji) are allowed.
    expect(displayNameProblem(`Mo${cp(0x200f)}az`)).toBeNull();
    expect(displayNameProblem(`${cp(0x1f468, 0x200d, 0x1f4bb)} Moaaz`)).toBeNull();
  });
});
